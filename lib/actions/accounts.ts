'use server';

// Admin console actions for sign-in accounts (the People section of /access).
// requireAdmin() first, inputs validated, writes through
// lib/mutations/accounts.ts, every change recorded in auth_events. Setup
// links are returned to the admin ONCE to hand over out of band; nothing is
// emailed (no mail vendor), and only the link's hash is stored.

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { requireAdmin, UUID_RE } from './shared';
import { normalizeEmail } from '../accounts/core';
import { authConfig, getAccountById, getSession, requestMeta } from '../accounts/server';
import {
  createAccount, recordAuthEvent, resetAccount, revokeAccountSessions, revokeAllSessions, setAccountDisabled,
} from '../mutations/accounts';
import { one } from '../db';

export interface SetupLinkResult { ok: true; name: string; email: string; link: string; expiresAt: string }
export type AdminResult = { ok: true; message?: string } | { ok: false; error: string };

async function baseUrl(): Promise<string> {
  const env = process.env.APP_BASE_URL?.replace(/\/+$/, '');
  if (env) return env;
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

function setupLink(base: string, token: string): string {
  return `${base}/account/setup#t=${token}`;
}

function keyDays(): number {
  const n = Number(process.env.PORTAL_KEY_DEFAULT_DAYS);
  return Number.isFinite(n) && n >= 1 && n <= 3650 ? Math.floor(n) : 90;
}

async function actor(): Promise<{ id: string | null; email: string | null }> {
  const s = await getSession();
  return { id: s?.accountId ?? null, email: s?.email ?? null };
}

async function otherActiveAdmin(accountId: string): Promise<boolean> {
  const r = await one<{ n: number }>(`select count(*)::int as n from accounts where role = 'admin' and status = 'active' and id <> $1::uuid`, [accountId]);
  return Boolean(r?.n);
}

function uuid(id: unknown): string {
  if (typeof id !== 'string' || !UUID_RE.test(id)) throw new Error('Unknown account.');
  return id;
}

export async function createAccountAction(fd: FormData): Promise<SetupLinkResult | { ok: false; error: string }> {
  await requireAdmin();
  const name = String(fd.get('name') ?? '').trim().slice(0, 120);
  const email = normalizeEmail(fd.get('email'));
  const role = fd.get('role') === 'admin' ? 'admin' : 'member';
  if (!name) return { ok: false, error: 'Give the person a name.' };
  if (!email) return { ok: false, error: 'That email does not look right.' };
  const by = await actor();
  const meta = await requestMeta();
  try {
    const r = await createAccount({
      email, name, role, createdBy: by.id, setupHours: authConfig().setupLinkHours, keyDays: keyDays(),
      authSecret: process.env.AUTH_SECRET ?? '',
    });
    await recordAuthEvent({ event: 'account_created', ok: true, accountId: r.accountId, email, ip: meta.ip, ua: meta.ua, detail: { role, by: by.email ?? 'maintainer password' } });
    revalidatePath('/access');
    return { ok: true, name, email, link: setupLink(await baseUrl(), r.token), expiresAt: r.expiresAt };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (/duplicate key|accounts_email_key/.test(msg)) return { ok: false, error: 'There is already an account for that email.' };
    console.error('[auth] create account failed', msg);
    return { ok: false, error: 'Could not create the account.' };
  }
}

// New setup link = full reset: password, authenticator and recovery codes are
// cleared and every session ends. For a lost phone, a forgotten password, or
// an invite that expired. Confirm who is asking before using it (ASVS 6.4.4).
export async function resetAccountAction(id: string): Promise<SetupLinkResult | { ok: false; error: string }> {
  await requireAdmin();
  const accountId = uuid(id);
  const by = await actor();
  if (by.id === accountId) return { ok: false, error: 'You cannot reset your own account here. Use your account page, or ask another admin.' };
  const account = await getAccountById(accountId);
  if (!account) return { ok: false, error: 'Unknown account.' };
  // Same guard as Disable: a reset takes an admin out of 'active', and with no
  // active admin left the shared-password bootstrap window would reopen.
  if (account.role === 'admin' && account.status === 'active' && !(await otherActiveAdmin(accountId))) {
    return { ok: false, error: 'This is the last active admin. Add another admin first.' };
  }
  const meta = await requestMeta();
  const r = await resetAccount(accountId, by.id, authConfig().setupLinkHours);
  if (!r) return { ok: false, error: 'Unknown account.' };
  await recordAuthEvent({ event: 'account_reset', ok: true, accountId, email: account.email, ip: meta.ip, ua: meta.ua, detail: { by: by.email ?? 'maintainer password' } });
  revalidatePath('/access');
  return { ok: true, name: account.name, email: account.email, link: setupLink(await baseUrl(), r.token), expiresAt: r.expiresAt };
}

export async function setAccountDisabledAction(id: string, disabled: boolean): Promise<AdminResult> {
  await requireAdmin();
  const accountId = uuid(id);
  const by = await actor();
  if (disabled && by.id === accountId) return { ok: false, error: 'You cannot disable your own account.' };
  const account = await getAccountById(accountId);
  if (!account) return { ok: false, error: 'Unknown account.' };
  if (disabled && account.role === 'admin' && account.status === 'active' && !(await otherActiveAdmin(accountId))) {
    return { ok: false, error: 'This is the last active admin. Add another admin first.' };
  }
  const changed = await setAccountDisabled(accountId, disabled);
  if (!changed) return { ok: false, error: 'Nothing to change.' };
  const meta = await requestMeta();
  await recordAuthEvent({ event: disabled ? 'account_disabled' : 'account_enabled', ok: true, accountId, email: account.email, ip: meta.ip, ua: meta.ua, detail: { by: by.email ?? 'maintainer password' } });
  revalidatePath('/access');
  return { ok: true, message: disabled ? `${account.name} is disabled and signed out everywhere.` : `${account.name} can sign in again.` };
}

export async function revokeAccountSessionsAction(id: string): Promise<AdminResult> {
  await requireAdmin();
  const accountId = uuid(id);
  const by = await actor();
  const account = await getAccountById(accountId);
  if (!account) return { ok: false, error: 'Unknown account.' };
  const keep = by.id === accountId ? (await getSession())?.sessionId ?? null : null;
  const n = await revokeAccountSessions(accountId, 'admin_revoked', keep);
  const meta = await requestMeta();
  await recordAuthEvent({ event: 'sessions_revoked', ok: true, accountId, email: account.email, ip: meta.ip, ua: meta.ua, detail: { count: n, by: by.email ?? 'maintainer password' } });
  revalidatePath('/access');
  return { ok: true, message: `Signed out ${n} session${n === 1 ? '' : 's'}.` };
}

// Every account everywhere, except the admin doing it.
export async function revokeAllSessionsAction(): Promise<AdminResult> {
  await requireAdmin();
  const s = await getSession();
  const n = await revokeAllSessions('admin_revoked_all', s?.sessionId ?? null);
  const meta = await requestMeta();
  await recordAuthEvent({ event: 'sessions_revoked', ok: true, accountId: s?.accountId ?? null, email: s?.email ?? null, ip: meta.ip, ua: meta.ua, detail: { count: n, scope: 'all' } });
  revalidatePath('/access');
  return { ok: true, message: `Signed out ${n} session${n === 1 ? '' : 's'} across every account.` };
}

// Clears the failure count for one account's email (the lockout resets).
export async function unlockAccountAction(id: string): Promise<AdminResult> {
  await requireAdmin();
  const accountId = uuid(id);
  const account = await getAccountById(accountId);
  if (!account) return { ok: false, error: 'Unknown account.' };
  const by = await actor();
  const meta = await requestMeta();
  await recordAuthEvent({ event: 'unlock', ok: true, accountId, email: account.email, ip: meta.ip, ua: meta.ua, detail: { by: by.email ?? 'maintainer password' } });
  revalidatePath('/access');
  return { ok: true, message: `${account.name} can try again now.` };
}
