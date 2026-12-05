// Writes for sign-in accounts (docs/auth.md). The only writer of accounts,
// account_sessions, account_setup_tokens, account_recovery_codes, auth_events
// and auth_pow_spent. Callers are lib/actions/signin.ts (public sign-in
// flows, each gated by its own proof: a robot check, a password, a code, a
// setup token), lib/actions/accounts.ts (admin, requireAdmin first), and
// lib/auth.ts (sign-out).

import type { PoolClient } from 'pg';
import { exec, one, withTx } from '../db';
import { newToken, sha256Hex, SESSION } from '../accounts/core';
import { SQL_SPEND_POW, SQL_TRIM_SESSIONS } from '../accounts/sql';
import { generateKey, hashKey } from '../portal/keys';

export type AuthEvent =
  | 'login_password' | 'login_code' | 'login_recovery' | 'login_resume' | 'legacy_admin_login'
  | 'pow_failed' | 'locked' | 'logout'
  | 'account_created' | 'setup_link_issued' | 'setup_password' | 'setup_complete' | 'setup_failed'
  | 'account_reset' | 'account_disabled' | 'account_enabled' | 'unlock'
  | 'password_changed' | 'password_change_failed' | 'recovery_regenerated' | 'sessions_revoked'
  | 'cli_session' | 'cli_bootstrap';

// Never throws: an audit write failing must not turn into an unhandled error
// in a sign-in path. Failures are logged. Awaited by callers on failure paths
// so the lockout count is current before the response returns.
export async function recordAuthEvent(e: {
  event: AuthEvent; ok: boolean; accountId?: string | null; email?: string | null;
  ip?: string | null; ua?: string | null; detail?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    await exec(
      `insert into auth_events (account_id, email, event, ok, ip, user_agent, detail)
       values ($1::uuid, $2, $3, $4, $5, $6, $7::jsonb)`,
      [e.accountId ?? null, e.email ?? null, e.event, e.ok, e.ip ?? null, e.ua ?? null, e.detail ? JSON.stringify(e.detail) : null]
    );
  } catch (err) {
    console.error('[auth] audit write failed', e.event, err instanceof Error ? err.message : err);
  }
}

// True the first time a robot-check challenge is presented, false on replay.
export async function spendPow(challenge: string, expiresAt: Date): Promise<boolean> {
  const row = await one<{ challenge: string }>(SQL_SPEND_POW, [challenge, expiresAt.toISOString()]);
  if (Math.random() < 0.05) {
    exec(`delete from auth_pow_spent where expires_at < now() - interval '1 hour'`).catch(() => undefined);
  }
  return Boolean(row);
}

// ---------------------------------------------------------------- provisioning

async function issueSetupTokenTx(c: PoolClient, accountId: string, createdBy: string | null, hours: number): Promise<{ token: string; expiresAt: string }> {
  await c.query(
    `update account_setup_tokens set revoked_at = now()
      where account_id = $1::uuid and used_at is null and revoked_at is null`,
    [accountId]
  );
  const token = newToken();
  const expiresAt = new Date(Date.now() + hours * 3_600_000).toISOString();
  await c.query(
    `insert into account_setup_tokens (account_id, token_hash, created_by, expires_at) values ($1::uuid, $2, $3::uuid, $4)`,
    [accountId, sha256Hex(token), createdBy, expiresAt]
  );
  return { token, expiresAt };
}

// A new person. Members get their own access-key row (the key itself is never
// shown or stored in clear; only its hash exists) so every keyholder budget,
// usage log and saved view keyed by key id applies to them unchanged.
export async function createAccount(input: {
  email: string; name: string; role: 'admin' | 'member'; createdBy: string | null; setupHours: number;
  keyDays: number; authSecret: string;
}): Promise<{ accountId: string; token: string; expiresAt: string }> {
  return withTx(async (c) => {
    let portalKeyId: string | null = null;
    if (input.role === 'member') {
      const { key, prefix } = generateKey();
      const k = await c.query(
        `insert into portal_keys (name, email, key_prefix, key_hash, expires_at, notes)
         values ($1, $2, $3, $4, now() + make_interval(days => $5::int), 'Sign-in account (the key itself is never shown)')
         returning id::text as id`,
        [input.name, input.email, prefix, hashKey(input.authSecret, key), input.keyDays]
      );
      portalKeyId = k.rows[0].id as string;
    }
    const a = await c.query(
      `insert into accounts (email, name, role, portal_key_id, created_by)
       values ($1, $2, $3, $4::uuid, $5::uuid) returning id::text as id`,
      [input.email, input.name, input.role, portalKeyId, input.createdBy]
    );
    const accountId = a.rows[0].id as string;
    const setup = await issueSetupTokenTx(c, accountId, input.createdBy, input.setupHours);
    return { accountId, ...setup };
  });
}

// Clears every credential, ends every session, and issues a fresh setup link.
// The help-desk reset: the person proves who they are to the admin out of
// band, then sets a new password and authenticator from the link.
export async function resetAccount(accountId: string, by: string | null, setupHours: number): Promise<{ token: string; expiresAt: string } | null> {
  return withTx(async (c) => {
    const r = await c.query(
      `update accounts set status = 'invited', password_hash = null, totp_secret_enc = null, totp_last_step = null,
              disabled_at = null
        where id = $1::uuid returning id`,
      [accountId]
    );
    if (!r.rowCount) return null;
    await c.query(`update account_sessions set revoked_at = now(), revoked_reason = 'account_reset' where account_id = $1::uuid and revoked_at is null`, [accountId]);
    await c.query(`delete from account_recovery_codes where account_id = $1::uuid`, [accountId]);
    return issueSetupTokenTx(c, accountId, by, setupHours);
  });
}

export async function setAccountDisabled(accountId: string, disabled: boolean): Promise<boolean> {
  return withTx(async (c) => {
    const r = disabled
      ? await c.query(`update accounts set status = 'disabled', disabled_at = now() where id = $1::uuid returning id`, [accountId])
      : await c.query(
        `update accounts set disabled_at = null,
                status = case when password_hash is not null and totp_secret_enc is not null and activated_at is not null then 'active' else 'invited' end
          where id = $1::uuid and status = 'disabled' returning id`,
        [accountId]
      );
    if (disabled && r.rowCount) {
      await c.query(`update account_sessions set revoked_at = now(), revoked_reason = 'account_disabled' where account_id = $1::uuid and revoked_at is null`, [accountId]);
    }
    return Boolean(r.rowCount);
  });
}

// ---------------------------------------------------------------- setup (from the link)

// Step 2 of setup: the password and a fresh authenticator seed, stored while
// the account is still 'invited'. Re-running it (a person who reloads the
// page) replaces both. Refuses a used, revoked or expired link.
export async function setupStoreFactors(tokenHash: string, passwordHash: string, sealFor: (accountId: string) => string): Promise<string | null> {
  return withTx(async (c) => {
    const t = await c.query(
      `select t.account_id::text as account_id
         from account_setup_tokens t join accounts a on a.id = t.account_id
        where t.token_hash = $1 and t.used_at is null and t.revoked_at is null and t.expires_at > now()
          and a.status = 'invited'
        for update of t`,
      [tokenHash]
    );
    const accountId = t.rows[0]?.account_id as string | undefined;
    if (!accountId) return null;
    await c.query(
      `update accounts set password_hash = $2, totp_secret_enc = $3, totp_last_step = null where id = $1::uuid`,
      [accountId, passwordHash, sealFor(accountId)]
    );
    return accountId;
  });
}

// Step 3 of setup: the first code proved the authenticator works. Burns the
// link, activates the account, stores the recovery codes, ends any older
// session. One transaction, so a double submit cannot activate twice.
export async function setupComplete(tokenHash: string, accountId: string, step: number, recoveryHashes: string[]): Promise<boolean> {
  return withTx(async (c) => {
    const t = await c.query(
      `update account_setup_tokens set used_at = now()
        where token_hash = $1 and account_id = $2::uuid and used_at is null and revoked_at is null and expires_at > now()
        returning id`,
      [tokenHash, accountId]
    );
    if (!t.rowCount) return false;
    const a = await c.query(
      `update accounts set status = 'active', activated_at = now(), password_changed_at = now(), totp_last_step = $2
        where id = $1::uuid and status = 'invited' and password_hash is not null and totp_secret_enc is not null
        returning id`,
      [accountId, step]
    );
    if (!a.rowCount) throw new Error('setup_state');
    await c.query(`delete from account_recovery_codes where account_id = $1::uuid`, [accountId]);
    for (const h of recoveryHashes) {
      await c.query(`insert into account_recovery_codes (account_id, code_hash) values ($1::uuid, $2)`, [accountId, h]);
    }
    await c.query(`update account_sessions set revoked_at = now(), revoked_reason = 'setup' where account_id = $1::uuid and revoked_at is null`, [accountId]);
    return true;
  });
}

// ---------------------------------------------------------------- second factor bookkeeping

// The atomic half of TOTP replay protection: stores the step only if it is
// newer than the stored one, so two requests racing with the same code cannot
// both succeed. False = treat as a replayed code.
export async function claimTotpStep(accountId: string, step: number): Promise<boolean> {
  const r = await one<{ id: string }>(
    `update accounts set totp_last_step = $2
      where id = $1::uuid and status = 'active' and (totp_last_step is null or totp_last_step < $2)
      returning id::text as id`,
    [accountId, step]
  );
  return Boolean(r);
}

export async function consumeRecoveryCode(accountId: string, codeHash: string): Promise<boolean> {
  const r = await one<{ id: string }>(
    `update account_recovery_codes set used_at = now()
      where account_id = $1::uuid and code_hash = $2 and used_at is null
      returning id::text as id`,
    [accountId, codeHash]
  );
  return Boolean(r);
}

export async function replaceRecoveryCodes(accountId: string, hashes: string[]): Promise<void> {
  await withTx(async (c) => {
    await c.query(`delete from account_recovery_codes where account_id = $1::uuid`, [accountId]);
    for (const h of hashes) {
      await c.query(`insert into account_recovery_codes (account_id, code_hash) values ($1::uuid, $2)`, [accountId, h]);
    }
  });
}

// A changed password (changed = true) also ends every other session; a
// silent cost upgrade on sign-in (changed = false) only swaps the hash.
export async function setPasswordHash(accountId: string, hash: string, opts: { changed: boolean; keepSessionId?: string | null }): Promise<void> {
  await withTx(async (c) => {
    await c.query(
      `update accounts set password_hash = $2, password_changed_at = case when $3::boolean then now() else password_changed_at end where id = $1::uuid`,
      [accountId, hash, opts.changed]
    );
    if (opts.changed) {
      await c.query(
        `update account_sessions set revoked_at = now(), revoked_reason = 'password_changed'
          where account_id = $1::uuid and revoked_at is null and ($2::uuid is null or id <> $2::uuid)`,
        [accountId, opts.keepSessionId ?? null]
      );
    }
  });
}

// ---------------------------------------------------------------- sessions

export async function createSession(input: {
  accountId: string; via: 'login' | 'recovery' | 'setup' | 'cli'; ip: string | null; ua: string | null;
  maxHours: number; idleExempt?: boolean;
}): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + input.maxHours * 3_600_000);
  await withTx(async (c) => {
    await c.query(
      `insert into account_sessions (account_id, token_hash, expires_at, idle_exempt, via, ip, user_agent)
       values ($1::uuid, $2, $3, $4, $5, $6, $7)`,
      [input.accountId, sha256Hex(token), expiresAt.toISOString(), Boolean(input.idleExempt), input.via, input.ip, input.ua]
    );
    await c.query(SQL_TRIM_SESSIONS, [input.accountId, SESSION.perAccount]);
    if (input.via !== 'cli') await c.query(`update accounts set last_login_at = now() where id = $1::uuid`, [input.accountId]);
  });
  return { token, expiresAt };
}

// Continuing an idle session with the password: a NEW token (ASVS 7.2.4) on a
// new row that keeps the original sign-in time and overall expiry, so the
// password alone never extends a session past its full-sign-in lifetime.
export async function rotateIdleSession(sessionId: string, ip: string | null, ua: string | null): Promise<{ token: string; expiresAt: Date } | null> {
  return withTx(async (c) => {
    const old = await c.query(
      `update account_sessions set revoked_at = now(), revoked_reason = 'rotated'
        where id = $1::uuid and revoked_at is null and expires_at > now()
        returning account_id::text as account_id, mfa_at, expires_at`,
      [sessionId]
    );
    const row = old.rows[0] as { account_id: string; mfa_at: Date; expires_at: Date } | undefined;
    if (!row) return null;
    const token = newToken();
    await c.query(
      `insert into account_sessions (account_id, token_hash, mfa_at, expires_at, via, ip, user_agent)
       values ($1::uuid, $2, $3, $4, 'resume', $5, $6)`,
      [row.account_id, sha256Hex(token), row.mfa_at, row.expires_at, ip, ua]
    );
    return { token, expiresAt: new Date(row.expires_at) };
  });
}

export async function touchSession(sessionId: string): Promise<void> {
  await exec(`update account_sessions set last_seen_at = now() where id = $1::uuid and revoked_at is null`, [sessionId]).catch(() => undefined);
}

export async function revokeSessionByToken(token: string, reason: string): Promise<void> {
  await exec(`update account_sessions set revoked_at = now(), revoked_reason = $2 where token_hash = $1 and revoked_at is null`, [sha256Hex(token), reason]);
}

export async function revokeSessionById(sessionId: string, accountId: string, reason: string): Promise<boolean> {
  const n = await exec(
    `update account_sessions set revoked_at = now(), revoked_reason = $3 where id = $1::uuid and account_id = $2::uuid and revoked_at is null`,
    [sessionId, accountId, reason]
  );
  return n > 0;
}

export async function revokeAccountSessions(accountId: string, reason: string, exceptSessionId?: string | null): Promise<number> {
  return exec(
    `update account_sessions set revoked_at = now(), revoked_reason = $2
      where account_id = $1::uuid and revoked_at is null and ($3::uuid is null or id <> $3::uuid)`,
    [accountId, reason, exceptSessionId ?? null]
  );
}

export async function revokeAllSessions(reason: string, exceptSessionId?: string | null): Promise<number> {
  return exec(
    `update account_sessions set revoked_at = now(), revoked_reason = $1 where revoked_at is null and ($2::uuid is null or id <> $2::uuid)`,
    [reason, exceptSessionId ?? null]
  );
}
