// The request-side half of sign-in accounts: which session the cookie names,
// whether an admin has finished setup, failure counts for the lockout, and the
// caller's address. Reads only; every write is in lib/mutations/accounts.ts.
// Server-only (next/headers + the pg pool). docs/auth.md has the design.

import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { after } from 'next/server';
import { one } from '../db';
import {
  envNumber, isTokenShape, LOCK, POW, SESSION, sessionState, sha256Hex, type SessionState,
} from './core';
import {
  FAILURE_EVENTS, IP_FAILURE_EVENTS, SETUP_FAILURE_EVENTS, SQL_EMAIL_FAILURES, SQL_ENROLLED_ADMIN_EXISTS, SQL_IP_FAILURES,
  SQL_SESSION_BY_HASH,
} from './sql';
import { touchSession } from '../mutations/accounts';

export type AccountRole = 'admin' | 'member';

export interface AccountSession {
  sessionId: string;
  accountId: string;
  email: string;
  name: string;
  role: AccountRole;
  portalKeyId: string | null;
  mfaAt: Date;
  expiresAt: Date;
  lastSeenAt: Date;
  via: string;
}

// ---------------------------------------------------------------- configuration

export function authConfig() {
  return {
    sessionMaxHours: envNumber(process.env.AUTH_SESSION_MAX_HOURS, SESSION.maxHours, 1, 168),
    sessionIdleMinutes: envNumber(process.env.AUTH_SESSION_IDLE_MINUTES, SESSION.idleMinutes, 5, 1440),
    setupLinkHours: envNumber(process.env.AUTH_SETUP_LINK_HOURS, 72, 1, 168),
    powMaxNumber: envNumber(process.env.AUTH_POW_MAX_NUMBER, POW.maxNumber, 1_000, 2_000_000),
  };
}

// __Host- in production: Secure, Path=/, no Domain, so no subdomain or plain
// http page can set or overwrite it (NIST 800-63B 5.1.1). Plain name on
// localhost dev, where the cookie cannot be Secure.
export function sessionCookieName(): string {
  return process.env.NODE_ENV === 'production' ? '__Host-atlas_session' : 'atlas_session';
}
export const SESSION_COOKIE_NAMES = ['__Host-atlas_session', 'atlas_session'] as const;

export function pendingCookieName(): string {
  return process.env.NODE_ENV === 'production' ? '__Host-atlas_mfa' : 'atlas_mfa';
}

export function secureCookies(): boolean {
  return process.env.NODE_ENV === 'production';
}

// ---------------------------------------------------------------- request metadata

// The caller's address as the platform reports it (first X-Forwarded-For hop,
// the same rule the rest of the app uses), and a trimmed user agent. On
// Vercel this is trustworthy: the platform overwrites X-Forwarded-For with
// the connecting client's address and does not forward a client-sent value
// (Vercel's documented anti-spoofing behavior). Behind any other proxy that
// passes the header through, the per-address limit would be spoofable; the
// per-account limit does not depend on it.
export async function requestMeta(): Promise<{ ip: string; ua: string | null }> {
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip')?.trim() || 'unknown';
  const ua = (h.get('user-agent') ?? '').slice(0, 300) || null;
  return { ip: ip.slice(0, 64), ua };
}

// ---------------------------------------------------------------- sessions

interface SessionRow {
  session_id: string;
  account_id: string;
  created_at: Date;
  mfa_at: Date;
  last_seen_at: Date;
  expires_at: Date;
  idle_exempt: boolean;
  revoked_at: Date | null;
  via: string;
  email: string;
  name: string;
  role: AccountRole;
  status: 'invited' | 'active' | 'disabled';
  portal_key_id: string | null;
}

export interface ResolvedSession { state: SessionState | 'none'; session: AccountSession | null }

// The cookie's session and its state, once per request. Fails CLOSED: a
// malformed cookie, an unknown hash, a disabled or not-yet-active account, or
// a database error all read as "no session".
export const resolveSession = cache(async (): Promise<ResolvedSession> => {
  const store = await cookies();
  const token = store.get(sessionCookieName())?.value;
  if (!isTokenShape(token)) return { state: 'none', session: null };
  let row: SessionRow | null;
  try {
    row = await one<SessionRow>(SQL_SESSION_BY_HASH, [sha256Hex(token)]);
  } catch (e) {
    console.error('[auth] session lookup failed', e instanceof Error ? e.message : e);
    return { state: 'none', session: null };
  }
  if (!row || row.status !== 'active') return { state: 'none', session: null };
  const now = Date.now();
  const idleMs = authConfig().sessionIdleMinutes * 60_000;
  const state = sessionState(
    { expiresAt: row.expires_at, lastSeenAt: row.last_seen_at, revokedAt: row.revoked_at, idleExempt: row.idle_exempt },
    now,
    idleMs
  );
  const session: AccountSession = {
    sessionId: row.session_id,
    accountId: row.account_id,
    email: row.email,
    name: row.name,
    role: row.role,
    portalKeyId: row.portal_key_id,
    mfaAt: row.mfa_at,
    expiresAt: row.expires_at,
    lastSeenAt: row.last_seen_at,
    via: row.via,
  };
  if (state === 'active' && now - row.last_seen_at.getTime() > SESSION.touchEveryMs) {
    const id = row.session_id;
    try {
      after(() => touchSession(id));
    } catch {
      // Outside a request scope (never expected for a cookie-bearing call): skip the touch.
    }
  }
  return { state, session: state === 'active' || state === 'idle' ? session : null };
});

// The signed-in account, or null.
export async function getSession(): Promise<AccountSession | null> {
  const r = await resolveSession();
  return r.state === 'active' ? r.session : null;
}

// A session past its idle timeout but inside its overall lifetime: the person
// may continue with their password alone (NIST 800-63B-4 2.2.3).
export async function getIdleSession(): Promise<AccountSession | null> {
  const r = await resolveSession();
  return r.state === 'idle' ? r.session : null;
}

// ---------------------------------------------------------------- the legacy bridge

// While no admin account has finished setup, the shared ADMIN_PASSWORD login
// and its static cookie keep working, so the first admin can be added from the
// console. Once one exists both stop at once. A database error reads as
// "exists" (legacy refused): fail closed.
export const enrolledAdminExists = cache(async (): Promise<boolean> => {
  try {
    const r = await one<{ yes: boolean }>(SQL_ENROLLED_ADMIN_EXISTS);
    return Boolean(r?.yes);
  } catch (e) {
    console.error('[auth] enrolled-admin check failed', e instanceof Error ? e.message : e);
    return true;
  }
});

// ---------------------------------------------------------------- lockout

export async function failureCounts(email: string | null, ip: string): Promise<{ email: number; ip: number }> {
  const [byEmail, byIp] = await Promise.all([
    email ? one<{ n: number }>(SQL_EMAIL_FAILURES, [email, LOCK.windowMinutes, [...FAILURE_EVENTS, ...SETUP_FAILURE_EVENTS]]) : Promise.resolve({ n: 0 }),
    one<{ n: number }>(SQL_IP_FAILURES, [ip, LOCK.windowMinutes, IP_FAILURE_EVENTS]),
  ]);
  return { email: byEmail?.n ?? 0, ip: byIp?.n ?? 0 };
}

// ---------------------------------------------------------------- login-path reads

export interface AuthAccountRow {
  id: string;
  email: string;
  name: string;
  role: AccountRole;
  status: 'invited' | 'active' | 'disabled';
  password_hash: string | null;
  totp_secret_enc: string | null;
  totp_last_step: number | null;
}

const AUTH_ACCOUNT_COLS = `id::text as id, email, name, role, status, password_hash, totp_secret_enc,
  totp_last_step::float8 as totp_last_step`;

export async function getAccountByEmail(email: string): Promise<AuthAccountRow | null> {
  return one<AuthAccountRow>(`select ${AUTH_ACCOUNT_COLS} from accounts where email = $1`, [email]);
}

export async function getAccountById(id: string): Promise<AuthAccountRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return one<AuthAccountRow>(`select ${AUTH_ACCOUNT_COLS} from accounts where id = $1::uuid`, [id]);
}

// A setup link that can still be used: unused, unrevoked, unexpired, and its
// account still waiting for setup.
export async function findSetupToken(tokenHash: string): Promise<{
  accountId: string; email: string; name: string; role: AccountRole; expiresAt: Date; hasFactors: boolean;
} | null> {
  const r = await one<{ account_id: string; email: string; name: string; role: AccountRole; expires_at: Date; has_factors: boolean }>(
    `select t.account_id::text as account_id, a.email, a.name, a.role, t.expires_at,
            (a.password_hash is not null and a.totp_secret_enc is not null) as has_factors
       from account_setup_tokens t join accounts a on a.id = t.account_id
      where t.token_hash = $1 and t.used_at is null and t.revoked_at is null and t.expires_at > now()
        and a.status = 'invited'`,
    [tokenHash]
  );
  return r ? { accountId: r.account_id, email: r.email, name: r.name, role: r.role, expiresAt: r.expires_at, hasFactors: r.has_factors } : null;
}
