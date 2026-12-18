// DB-backed tests for the newsletter lists (migration 0090): who is due, and
// the claim that keeps anyone from getting one issue twice. Runs the exact SQL
// in lib/newsletters/sql.ts. ROLLBACK-ONLY: one transaction, rolled back.
// Run: node scripts/test-newsletters-db.mjs
import { config } from 'dotenv';
config({ path: '.env.local' });
import assert from 'node:assert/strict';
import pg from 'pg';
import { SQL_CLAIM_SEND, SQL_DUE_RECIPIENTS, SQL_FINISH_SEND, SQL_UNSUBSCRIBE } from '../lib/newsletters/sql.ts';

const c = new pg.Client({
  host: process.env.SUPABASE_DB_HOST, port: Number(process.env.SUPABASE_DB_PORT), user: process.env.SUPABASE_DB_USER,
  password: process.env.SUPABASE_DB_PASSWORD, database: process.env.SUPABASE_DB_NAME, ssl: { rejectUnauthorized: false },
});
let pass = 0; let fail = 0;
async function check(name, fn) {
  await c.query('savepoint t');
  try { await fn(); pass += 1; console.log(`  ok  ${name}`); await c.query('release savepoint t'); }
  catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); await c.query('rollback to savepoint t'); }
}
const rejects = async (sql, params) => {
  await c.query('savepoint r');
  await assert.rejects(c.query(sql, params));
  await c.query('rollback to savepoint r');
};
const stamp = Date.now();
const person = async (name, keys, status = 'active') => {
  const id = (await c.query(`insert into newsletter_recipients (email, unsubscribe_token, status) values ($1, $2, $3) returning id::text as id`,
    [`${name}-${stamp}@example.invalid`, `tok-${name}-${stamp}`, status])).rows[0].id;
  for (const k of keys) await c.query(`insert into newsletter_subscriptions (recipient_id, newsletter) values ($1::uuid, $2)`, [id, k]);
  return id;
};
const due = async (key) => (await c.query(SQL_DUE_RECIPIENTS, [key])).rows.map((r) => r.id);
const KEY = `test-${stamp}`;
const claim = async (id, issue = KEY, key = 'preprint') => (await c.query(SQL_CLAIM_SEND, [key, issue, id, 3])).rows[0]?.id ?? null;
const row = async (id) => (await c.query(`select status, attempts, error, provider_id from newsletter_sends where id = $1::uuid`, [id])).rows[0];

await c.connect();
await c.query('begin');
try {
  let ada; let paused; let left; let other;
  await check('due: active and subscribed to this newsletter only', async () => {
    ada = await person('ada', ['preprint', 'savant']);
    paused = await person('paused', ['preprint'], 'paused');
    left = await person('left', ['preprint'], 'unsubscribed');
    other = await person('other', ['edition']);
    const ids = await due('preprint');
    assert.ok(ids.includes(ada));
    for (const id of [paused, left, other]) assert.ok(!ids.includes(id));
    assert.ok((await due('edition')).includes(other));
  });

  await check('the same address cannot be added twice, whatever its case', async () => {
    await rejects(`insert into newsletter_recipients (email, unsubscribe_token) values ($1, 'x')`, [`ADA-${stamp}@example.invalid`]);
  });

  let send;
  await check('claim: the first caller gets the send, a second gets nothing', async () => {
    send = await claim(ada);
    assert.ok(send);
    assert.equal(await claim(ada), null);
    assert.equal((await row(send)).attempts, 1);
  });

  await check('claim: paused, unsubscribed and unsubscribed-from people are refused at send time', async () => {
    for (const id of [paused, left, other]) assert.equal(await claim(id), null);
  });

  await check('a sent issue is never claimed again; another issue or newsletter is separate', async () => {
    await c.query(SQL_FINISH_SEND, [send, 'sent', 'prov-1', null]);
    assert.equal(await claim(ada), null);
    assert.ok(await claim(ada, `${KEY}-next`));
    assert.ok(await claim(ada, KEY, 'savant'));
  });

  await check('a failed send is retried twice more, then left alone', async () => {
    const issue = `${KEY}-fail`;
    const id = await claim(ada, issue);
    for (const attempt of [2, 3]) {
      await c.query(SQL_FINISH_SEND, [id, 'failed', null, 'Resend 503']);
      assert.equal(await claim(ada, issue), id, `attempt ${attempt} reuses the row`);
      const r = await row(id);
      assert.deepEqual([r.status, r.attempts, r.error], ['sending', attempt, null]);
    }
    await c.query(SQL_FINISH_SEND, [id, 'failed', null, 'Resend 503']);
    assert.equal(await claim(ada, issue), null);
  });

  await check("a send stuck in 'sending' is taken over after 15 minutes, not before", async () => {
    const stuck = async (issue, age) => {
      await c.query(`insert into newsletter_sends (newsletter, issue_key, recipient_id, email, updated_at) values ('preprint', $1, $2::uuid, 'a@example.invalid', now() - $3::interval)`, [issue, ada, age]);
      return claim(ada, issue);
    };
    assert.equal(await stuck(`${KEY}-s1`, '14 minutes'), null);
    assert.ok(await stuck(`${KEY}-s2`, '16 minutes'));
  });

  await check('test sends sit outside the once-per-issue rule', async () => {
    for (let i = 0; i < 2; i += 1) {
      await c.query(`insert into newsletter_sends (newsletter, issue_key, recipient_id, email, is_test) values ('preprint', $1, $2::uuid, 'a@example.invalid', true)`, [`${KEY}-t`, ada]);
    }
    assert.ok(await claim(ada, `${KEY}-t`), 'a test does not use up the real send');
  });

  await check('unsubscribe: by token, once, and it stops the next claim; an unknown token changes nothing', async () => {
    assert.equal((await c.query(SQL_UNSUBSCRIBE, ['nope'])).rowCount, 0);
    assert.equal((await c.query(SQL_UNSUBSCRIBE, [`tok-ada-${stamp}`])).rowCount, 1);
    assert.equal((await c.query(SQL_UNSUBSCRIBE, [`tok-ada-${stamp}`])).rowCount, 0);
    assert.ok(!(await due('preprint')).includes(ada));
    assert.equal(await claim(ada, `${KEY}-after`), null);
  });

  await check('row level security is on for all three tables, with no public policy', async () => {
    const r = await c.query(`select count(*)::int as n from pg_class where relname in ('newsletter_recipients', 'newsletter_subscriptions', 'newsletter_sends') and relrowsecurity`);
    assert.equal(r.rows[0].n, 3);
    const p = await c.query(`select count(*)::int as n from pg_policies where tablename like 'newsletter_%'`);
    assert.equal(p.rows[0].n, 0);
  });
} finally {
  await c.query('rollback');
  await c.end();
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
