// DB-backed tests for sign-in accounts (migration 0088): the schema's
// constraints and the exact lockout / session / robot-check SQL the app runs
// (lib/accounts/sql.ts). ROLLBACK-ONLY: everything happens inside one
// transaction that is rolled back, so it is safe against the live database.
// Run: node scripts/test-accounts-db.mjs
import { config } from 'dotenv';
config({ path: '.env.local' });
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  FAILURE_EVENTS, IP_FAILURE_EVENTS, SQL_EMAIL_FAILURES, SQL_IP_FAILURES, SQL_SESSION_BY_HASH, SQL_ENROLLED_ADMIN_EXISTS, SQL_SPEND_POW, SQL_TRIM_SESSIONS,
} from '../lib/accounts/sql.ts';
import { sha256Hex, newToken } from '../lib/accounts/core.ts';

const c = new pg.Client({
  host: process.env.SUPABASE_DB_HOST,
  port: Number(process.env.SUPABASE_DB_PORT),
  user: process.env.SUPABASE_DB_USER,
  password: process.env.SUPABASE_DB_PASSWORD,
  database: process.env.SUPABASE_DB_NAME,
  ssl: { rejectUnauthorized: false },
});

let pass = 0; let fail = 0;
async function check(name, fn) {
  await c.query('savepoint t');
  try { await fn(); pass += 1; console.log(`  ok  ${name}`); await c.query('release savepoint t'); }
  catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); await c.query('rollback to savepoint t'); }
}
const n = async (sql, params) => (await c.query(sql, params)).rows[0]?.n;
const EMAIL = `test-${Date.now()}@example.invalid`;
const IP = `test-ip-${Date.now()}`;

await c.connect();
await c.query('begin');
try {
  let accountId;
  await check('accounts: insert an invited member; email must be lowercase; unique email', async () => {
    accountId = (await c.query(`insert into accounts (email, name, role) values ($1, 'Test Person', 'member') returning id::text as id`, [EMAIL])).rows[0].id;
    await c.query('savepoint sp_inner');
    await assert.rejects(c.query(`insert into accounts (email, name, role) values ($1, 'Dup', 'member')`, [EMAIL]));
    await c.query('rollback to savepoint sp_inner');
    await assert.rejects(c.query(`insert into accounts (email, name, role) values ('UPPER@example.invalid', 'X', 'member')`));
    await c.query('rollback to savepoint sp_inner');
    await assert.rejects(c.query(`insert into accounts (email, name, role) values ('x@example.invalid', 'X', 'owner')`));
    await c.query('rollback to savepoint sp_inner');
  });

  await check('accounts: active status requires both factors (check constraint)', async () => {
    await c.query('savepoint sp_inner');
    await assert.rejects(c.query(`update accounts set status = 'active' where id = $1::uuid`, [accountId]));
    await c.query('rollback to savepoint sp_inner');
    await c.query(`update accounts set status = 'active', password_hash = 'scrypt$x', totp_secret_enc = 'v1.x' where id = $1::uuid`, [accountId]);
  });

  await check('lockout: failures count by email, reset by a later success, and by unlock', async () => {
    for (let i = 0; i < 3; i += 1) {
      await c.query(`insert into auth_events (email, event, ok, ip, at) values ($1, 'login_password', false, $2, now() - interval '1 minute')`, [EMAIL, IP]);
    }
    assert.equal(await n(SQL_EMAIL_FAILURES, [EMAIL, 15, FAILURE_EVENTS]), 3);
    await c.query(`insert into auth_events (email, event, ok, ip, at) values ($1, 'login_code', true, $2, now() - interval '30 seconds')`, [EMAIL, IP]);
    assert.equal(await n(SQL_EMAIL_FAILURES, [EMAIL, 15, FAILURE_EVENTS]), 0, 'success resets the count');
    await c.query(`insert into auth_events (email, event, ok, ip) values ($1, 'login_code', false, $2), ($1, 'password_change_failed', false, $2)`, [EMAIL, IP]);
    assert.equal(await n(SQL_EMAIL_FAILURES, [EMAIL, 15, FAILURE_EVENTS]), 2, 'code and password-change failures count');
    await c.query(`insert into auth_events (email, event, ok) values ($1, 'unlock', true)`, [EMAIL]);
    await c.query(`select pg_sleep(0.01)`);
    assert.equal(await n(SQL_EMAIL_FAILURES, [EMAIL, 15, FAILURE_EVENTS]), 0, 'unlock resets the count');
  });

  await check('lockout: a password success alone does NOT reset the count (only a completed sign-in does)', async () => {
    const e2 = `b-${EMAIL}`;
    await c.query(`insert into auth_events (email, event, ok, at) values ($1, 'login_code', false, now() - interval '2 minutes')`, [e2]);
    await c.query(`insert into auth_events (email, event, ok, at) values ($1, 'login_password', true, now() - interval '1 minute')`, [e2]);
    assert.equal(await n(SQL_EMAIL_FAILURES, [e2, 15, FAILURE_EVENTS]), 1);
  });

  await check('lockout: failures outside the window and non-failure events do not count; unknown emails count too', async () => {
    const e3 = `c-${EMAIL}`;
    await c.query(`insert into auth_events (email, event, ok, at) values ($1, 'login_password', false, now() - interval '20 minutes')`, [e3]);
    await c.query(`insert into auth_events (email, event, ok) values ($1, 'pow_failed', false), ($1, 'locked', false)`, [e3]);
    assert.equal(await n(SQL_EMAIL_FAILURES, [e3, 15, FAILURE_EVENTS]), 0);
    await c.query(`insert into auth_events (email, event, ok) values ($1, 'login_password', false)`, [e3]);
    assert.equal(await n(SQL_EMAIL_FAILURES, [e3, 15, FAILURE_EVENTS]), 1, 'no account row needed');
  });

  await check('lockout: per-address count counts credential guesses only (not free robot-check failures or lock notices)', async () => {
    const ip2 = `${IP}-2`;
    await c.query(
      `insert into auth_events (event, ok, ip) values
         ('pow_failed', false, $1), ('pow_failed', false, $1), ('locked', false, $1),
         ('legacy_admin_login', false, $1), ('login_password', false, $1), ('setup_failed', false, $1),
         ('login_code', true, $1)`,
      [ip2]
    );
    assert.equal(await n(SQL_IP_FAILURES, [ip2, 15, IP_FAILURE_EVENTS]), 3);
  });

  await check('sessions: lookup by token hash joins the account; trim keeps the newest N', async () => {
    const tokens = [];
    for (let i = 0; i < 4; i += 1) {
      const t = newToken();
      tokens.push(t);
      await c.query(
        `insert into account_sessions (account_id, token_hash, expires_at, created_at) values ($1::uuid, $2, now() + interval '1 hour', now() - make_interval(mins => $3::int))`,
        [accountId, sha256Hex(t), 10 - i]
      );
    }
    const row = (await c.query(SQL_SESSION_BY_HASH, [sha256Hex(tokens[3])])).rows[0];
    assert.equal(row.account_id, accountId);
    assert.equal(row.email, EMAIL);
    assert.equal(row.status, 'active');
    assert.ok(row.expires_at instanceof Date);
    assert.equal((await c.query(SQL_SESSION_BY_HASH, [sha256Hex(newToken())])).rowCount, 0);
    await c.query(SQL_TRIM_SESSIONS, [accountId, 2]);
    const live = (await c.query(`select token_hash from account_sessions where account_id = $1::uuid and revoked_at is null order by created_at desc`, [accountId])).rows.map((r) => r.token_hash);
    assert.deepEqual(live, [sha256Hex(tokens[3]), sha256Hex(tokens[2])]);
  });

  await check('enrolled-admin check: false for a member, true once an active admin exists', async () => {
    const before = (await c.query(SQL_ENROLLED_ADMIN_EXISTS)).rows[0].yes;
    await c.query(`insert into accounts (email, name, role, status, password_hash, totp_secret_enc) values ($1, 'Admin T', 'admin', 'active', 'scrypt$x', 'v1.x')`, [`admin-${EMAIL}`]);
    assert.equal((await c.query(SQL_ENROLLED_ADMIN_EXISTS)).rows[0].yes, true);
    if (before === false) console.log('        (no enrolled admin in the live database yet: the legacy password is still open)');
  });

  await check('robot check: a challenge is spent once', async () => {
    const ch = sha256Hex(`pow-${Date.now()}`);
    const exp = new Date(Date.now() + 600_000).toISOString();
    assert.equal((await c.query(SQL_SPEND_POW, [ch, exp])).rowCount, 1);
    assert.equal((await c.query(SQL_SPEND_POW, [ch, exp])).rowCount, 0);
  });

  await check('setup tokens and recovery codes cascade with the account', async () => {
    await c.query(`insert into account_setup_tokens (account_id, token_hash, expires_at) values ($1::uuid, $2, now() + interval '1 day')`, [accountId, sha256Hex(newToken())]);
    await c.query(`insert into account_recovery_codes (account_id, code_hash) values ($1::uuid, 'h1')`, [accountId]);
    await c.query(`delete from accounts where id = $1::uuid`, [accountId]);
    assert.equal(await n(`select count(*)::int as n from account_setup_tokens where account_id = $1::uuid`, [accountId]), 0);
    assert.equal(await n(`select count(*)::int as n from account_recovery_codes where account_id = $1::uuid`, [accountId]), 0);
    assert.equal(await n(`select count(*)::int as n from account_sessions where account_id = $1::uuid`, [accountId]), 0);
  });

  await check('RLS is enabled on every new table', async () => {
    const rows = (await c.query(
      `select relname, relrowsecurity from pg_class where relname = any($1::text[])`,
      [['accounts', 'account_sessions', 'account_setup_tokens', 'account_recovery_codes', 'auth_events', 'auth_pow_spent']]
    )).rows;
    assert.equal(rows.length, 6);
    for (const r of rows) assert.equal(r.relrowsecurity, true, r.relname);
  });
} finally {
  await c.query('rollback');
  await c.end();
}
console.log(`\n${pass} passed, ${fail} failed (rolled back)`);
process.exit(fail ? 1 : 0);
