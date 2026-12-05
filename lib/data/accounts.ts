// Reads for the People section of /access (admin) and the /account page (the
// signed-in person's own rows only). Callers gate first: adminGate() for the
// console, getSession() for /account, which passes its own account id.

import { q, one } from '../db';
import { LOCK } from '../accounts/core';
import { FAILURE_EVENTS, SQL_EMAIL_FAILURES } from '../accounts/sql';

export interface AccountListRow {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  status: 'invited' | 'active' | 'disabled';
  createdAt: string;
  activatedAt: string | null;
  lastLoginAt: string | null;
  liveSessions: number;
  recoveryLeft: number;
  setupLinkExpiresAt: string | null;
  keyExpiresAt: string | null;
  keyRevoked: boolean;
  locked: boolean;
}

export async function listAccounts(): Promise<AccountListRow[]> {
  const rows = await q<{
    id: string; email: string; name: string; role: 'admin' | 'member'; status: 'invited' | 'active' | 'disabled';
    created_at: string; activated_at: string | null; last_login_at: string | null; live_sessions: number; recovery_left: number;
    setup_expires_at: string | null; key_expires_at: string | null; key_revoked: boolean | null;
  }>(
    `select a.id::text as id, a.email, a.name, a.role, a.status,
            a.created_at::text as created_at, a.activated_at::text as activated_at, a.last_login_at::text as last_login_at,
            (select count(*)::int from account_sessions s
              where s.account_id = a.id and s.revoked_at is null and s.expires_at > now()) as live_sessions,
            (select count(*)::int from account_recovery_codes r where r.account_id = a.id and r.used_at is null) as recovery_left,
            (select max(t.expires_at)::text from account_setup_tokens t
              where t.account_id = a.id and t.used_at is null and t.revoked_at is null and t.expires_at > now()) as setup_expires_at,
            k.expires_at::text as key_expires_at, (k.revoked_at is not null) as key_revoked
       from accounts a left join portal_keys k on k.id = a.portal_key_id
      order by (a.status = 'disabled'), a.role, lower(a.name)`
  );
  const out: AccountListRow[] = [];
  for (const r of rows) {
    const f = await one<{ n: number }>(SQL_EMAIL_FAILURES, [r.email, LOCK.windowMinutes, FAILURE_EVENTS]);
    out.push({
      id: r.id, email: r.email, name: r.name, role: r.role, status: r.status,
      createdAt: r.created_at, activatedAt: r.activated_at, lastLoginAt: r.last_login_at,
      liveSessions: r.live_sessions, recoveryLeft: r.recovery_left, setupLinkExpiresAt: r.setup_expires_at,
      keyExpiresAt: r.key_expires_at, keyRevoked: Boolean(r.key_revoked), locked: (f?.n ?? 0) >= LOCK.max,
    });
  }
  return out;
}

export interface AuthEventRow {
  at: string;
  event: string;
  ok: boolean;
  email: string | null;
  name: string | null;
  ip: string | null;
  userAgent: string | null;
  detail: Record<string, unknown> | null;
}

// The audit trail, newest first.
export async function listAuthEvents(limit = 60, accountId?: string): Promise<AuthEventRow[]> {
  const rows = await q<{ at: string; event: string; ok: boolean; email: string | null; name: string | null; ip: string | null; user_agent: string | null; detail: Record<string, unknown> | null }>(
    `select e.at::text as at, e.event, e.ok, e.email, a.name, e.ip, e.user_agent, e.detail
       from auth_events e left join accounts a on a.id = e.account_id
      where ($2::uuid is null or e.account_id = $2::uuid)
      order by e.at desc limit $1`,
    [Math.min(Math.max(limit, 1), 500), accountId ?? null]
  );
  return rows.map((r) => ({ at: r.at, event: r.event, ok: r.ok, email: r.email, name: r.name, ip: r.ip, userAgent: r.user_agent, detail: r.detail }));
}

export interface SessionListRow {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  via: string;
  ip: string | null;
  userAgent: string | null;
}

// One account's live sessions (for /account; the caller passes its own id).
export async function listLiveSessions(accountId: string): Promise<SessionListRow[]> {
  const rows = await q<{ id: string; created_at: string; last_seen_at: string; expires_at: string; via: string; ip: string | null; user_agent: string | null }>(
    `select id::text as id, created_at::text as created_at, last_seen_at::text as last_seen_at, expires_at::text as expires_at,
            via, ip, user_agent
       from account_sessions
      where account_id = $1::uuid and revoked_at is null and expires_at > now()
      order by last_seen_at desc`,
    [accountId]
  );
  return rows.map((r) => ({ id: r.id, createdAt: r.created_at, lastSeenAt: r.last_seen_at, expiresAt: r.expires_at, via: r.via, ip: r.ip, userAgent: r.user_agent }));
}

export async function recoveryCodesLeft(accountId: string): Promise<number> {
  const r = await one<{ n: number }>(`select count(*)::int as n from account_recovery_codes where account_id = $1::uuid and used_at is null`, [accountId]);
  return r?.n ?? 0;
}

// The member's access-key validity, shown on /account.
export async function accountKeyState(portalKeyId: string | null): Promise<{ expiresAt: string; revoked: boolean } | null> {
  if (!portalKeyId) return null;
  const r = await one<{ expires_at: string; revoked: boolean }>(
    `select expires_at::text as expires_at, (revoked_at is not null) as revoked from portal_keys where id = $1::uuid`,
    [portalKeyId]
  );
  return r ? { expiresAt: r.expires_at, revoked: r.revoked } : null;
}
