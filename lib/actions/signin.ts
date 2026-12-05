'use server';

// The sign-in flows (docs/auth.md). Public by nature: each action is gated by
// its own proof (a robot check plus a password, a pending-step token plus a
// code, a setup token, or a live session plus a fresh password and code), never
// by isAdmin(). Every attempt lands in auth_events, which is also the lockout
// counter. Messages never say whether an email has an account.
//
// Not re-exported from lib/actions/index.ts: import from '@/lib/actions/signin'.

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { encode as encodeQr } from 'uqr';
import {
  checkPasswordPolicy, codePointLength, createPowChallenge, deriveKey, dummyPasswordHash, formatSetupKey, hashPassword,
  hashRecoveryCode, isLocked, isTokenShape, KEY_LABELS, newRecoveryCodes, newToken, newTotpSecret, normalizeEmail,
  normalizeRecoveryCode, openSecret, otpauthUri, parsePowSolution, PASSWORD_MAX, passwordVersion, PENDING_TTL_SEC,
  safeNext, sealSecret, sha256Hex, signPending, verifyPassword, verifyPending, verifyPow, verifyTotp, type PowChallenge,
} from '../accounts/core';
import {
  authConfig, failureCounts, findSetupToken, getAccountByEmail, getAccountById, getIdleSession, getSession, requestMeta,
  type AuthAccountRow,
} from '../accounts/server';
import { commonPasswordCheck } from '../accounts/blocklist';
import {
  claimTotpStep, consumeRecoveryCode, createSession, recordAuthEvent, replaceRecoveryCodes, revokeAccountSessions,
  rotateIdleSession, setPasswordHash, setupComplete, setupStoreFactors, spendPow,
} from '../mutations/accounts';
import { clearPendingCookie, readPendingCookie, setAccountSessionCookie, setPendingCookie } from '../auth';

const ISSUER = 'The AI Atlas';
const MSG = {
  generic: 'That email and password did not match.',
  locked: 'Too many attempts. Wait 15 minutes and try again, or ask the maintainer to unlock the account.',
  robot: 'The robot check did not finish. Wait for it to complete and try again.',
  expired: 'That sign-in step expired. Start again.',
  code: 'That code did not work. Use the newest code in your authenticator app, and check that your phone shows the right time.',
  recovery: 'That recovery code did not work. Each code works once.',
  setupLink: 'This setup link is not valid. It may have expired or already been used. Ask the maintainer for a new one.',
  unavailable: 'Sign-in is unavailable right now. Try again in a minute.',
} as const;

export interface FormResult { error?: string; message?: string; resetPow?: boolean; codes?: string[] }

function secret(): string | undefined {
  return process.env.AUTH_SECRET;
}

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
}

// ---------------------------------------------------------------- the robot check

export async function freshPowChallengeAction(): Promise<PowChallenge> {
  return createPowChallenge(deriveKey(secret(), KEY_LABELS.pow), { maxNumber: authConfig().powMaxNumber });
}

async function robotCheckPasses(fd: FormData, meta: { ip: string; ua: string | null }, email: string | null): Promise<boolean> {
  const v = verifyPow(deriveKey(secret(), KEY_LABELS.pow), parsePowSolution(fd.get('pow')), Date.now(), authConfig().powMaxNumber);
  const fresh = v.ok ? await spendPow(v.challenge, v.expiresAt) : false;
  if (!fresh) {
    await recordAuthEvent({ event: 'pow_failed', ok: false, email, ip: meta.ip, ua: meta.ua, detail: { reason: v.ok ? 'replayed' : v.reason } });
  }
  return fresh;
}

async function lockedOut(email: string | null, meta: { ip: string; ua: string | null }, accountId: string | null = null): Promise<boolean> {
  const c = await failureCounts(email, meta.ip);
  if (!isLocked(c.email, c.ip)) return false;
  await recordAuthEvent({ event: 'locked', ok: false, accountId, email, ip: meta.ip, ua: meta.ua, detail: { email_failures: c.email, ip_failures: c.ip } });
  return true;
}

// A password checked against the account, or against a dummy hash when the
// account is missing or not active, so every path costs one scrypt.
async function passwordMatches(pw: string, account: AuthAccountRow | null): Promise<{ ok: boolean; needsRehash: boolean }> {
  const usable = account && account.status === 'active' && account.password_hash ? account.password_hash : null;
  if (codePointLength(pw) > PASSWORD_MAX || pw.length > 1024) {
    await verifyPassword('x', await dummyPasswordHash());
    return { ok: false, needsRehash: false };
  }
  const r = await verifyPassword(pw, usable ?? (await dummyPasswordHash()));
  return usable ? r : { ok: false, needsRehash: false };
}

function totpSecretFor(account: AuthAccountRow): Buffer | null {
  if (!account.totp_secret_enc) return null;
  try {
    return openSecret(deriveKey(secret(), KEY_LABELS.totp), account.totp_secret_enc, account.id);
  } catch {
    return null; // AUTH_SECRET rotated or the row was tampered with: the person needs a reset.
  }
}

// A six-digit code checked AND claimed (the atomic replay guard), or false.
async function codeAccepted(account: AuthAccountRow, code: string): Promise<boolean> {
  const key = totpSecretFor(account);
  if (!key) return false;
  const v = verifyTotp(key, code, Date.now(), account.totp_last_step);
  return v.ok ? claimTotpStep(account.id, v.step) : false;
}

// ---------------------------------------------------------------- step 1: email + password

export async function signInPasswordAction(_prev: FormResult, fd: FormData): Promise<FormResult> {
  const meta = await requestMeta();
  const email = normalizeEmail(str(fd, 'email'));
  const pw = str(fd, 'password');
  const next = safeNext(str(fd, 'next'));
  if (!email || !pw) return { error: 'Enter your email and password.' };

  let pending: string;
  try {
    if (!(await robotCheckPasses(fd, meta, email))) return { error: MSG.robot, resetPow: true };
    if (await lockedOut(email, meta)) return { error: MSG.locked, resetPow: true };
    const account = await getAccountByEmail(email);
    const r = await passwordMatches(pw, account);
    if (!r.ok || !account) {
      await recordAuthEvent({ event: 'login_password', ok: false, accountId: account?.id ?? null, email, ip: meta.ip, ua: meta.ua });
      return { error: MSG.generic, resetPow: true };
    }
    let hash = account.password_hash!;
    if (r.needsRehash) {
      hash = await hashPassword(pw);
      await setPasswordHash(account.id, hash, { changed: false });
    }
    await recordAuthEvent({ event: 'login_password', ok: true, accountId: account.id, email, ip: meta.ip, ua: meta.ua });
    pending = signPending(deriveKey(secret(), KEY_LABELS.pending), {
      accountId: account.id,
      expSec: Math.floor(Date.now() / 1000) + PENDING_TTL_SEC,
      pwv: passwordVersion(hash),
      nonce: newToken(),
    });
  } catch (e) {
    console.error('[auth] password step failed', e instanceof Error ? e.message : e);
    return { error: MSG.unavailable, resetPow: true };
  }
  await setPendingCookie(pending);
  redirect(next === '/' ? '/login/verify' : `/login/verify?next=${encodeURIComponent(next)}`);
}

// ---------------------------------------------------------------- step 2: the code

export async function signInCodeAction(_prev: FormResult, fd: FormData): Promise<FormResult> {
  const meta = await requestMeta();
  const next = safeNext(str(fd, 'next'));
  const mode = str(fd, 'mode') === 'recovery' ? 'recovery' : 'code';
  const input = str(fd, 'code');
  let landing: string;
  try {
    const p = verifyPending(deriveKey(secret(), KEY_LABELS.pending), await readPendingCookie(), Date.now());
    const account = p ? await getAccountById(p.accountId) : null;
    if (!p || !account || account.status !== 'active' || !account.password_hash || passwordVersion(account.password_hash) !== p.pwv) {
      await clearPendingCookie();
      return { error: MSG.expired };
    }
    if (await lockedOut(account.email, meta, account.id)) return { error: MSG.locked };

    if (mode === 'code') {
      if (!(await codeAccepted(account, input))) {
        await recordAuthEvent({ event: 'login_code', ok: false, accountId: account.id, email: account.email, ip: meta.ip, ua: meta.ua });
        return { error: MSG.code };
      }
    } else {
      const n = normalizeRecoveryCode(input);
      if (!n || !(await consumeRecoveryCode(account.id, hashRecoveryCode(n)))) {
        await recordAuthEvent({ event: 'login_recovery', ok: false, accountId: account.id, email: account.email, ip: meta.ip, ua: meta.ua });
        return { error: MSG.recovery };
      }
    }
    const s = await createSession({
      accountId: account.id, via: mode === 'recovery' ? 'recovery' : 'login', ip: meta.ip, ua: meta.ua,
      maxHours: authConfig().sessionMaxHours,
    });
    await setAccountSessionCookie(s.token, s.expiresAt);
    await recordAuthEvent({ event: mode === 'recovery' ? 'login_recovery' : 'login_code', ok: true, accountId: account.id, email: account.email, ip: meta.ip, ua: meta.ua });
    landing = mode === 'recovery' ? '/account?notice=recovery' : next;
  } catch (e) {
    console.error('[auth] code step failed', e instanceof Error ? e.message : e);
    return { error: MSG.unavailable };
  }
  revalidatePath('/', 'layout');
  redirect(landing);
}

// ---------------------------------------------------------------- continue an idle session

// Past the idle timeout but inside the overall one: the password alone
// continues (NIST 800-63B-4 2.2.3), on a new token, without extending the
// overall lifetime.
export async function resumeSessionAction(_prev: FormResult, fd: FormData): Promise<FormResult> {
  const meta = await requestMeta();
  const next = safeNext(str(fd, 'next'));
  const pw = str(fd, 'password');
  try {
    const idle = await getIdleSession();
    if (!idle) return { error: 'Your session has ended. Sign in again.' };
    if (!pw) return { error: 'Enter your password.' };
    if (!(await robotCheckPasses(fd, meta, idle.email))) return { error: MSG.robot, resetPow: true };
    if (await lockedOut(idle.email, meta, idle.accountId)) return { error: MSG.locked, resetPow: true };
    const account = await getAccountById(idle.accountId);
    const r = await passwordMatches(pw, account);
    if (!r.ok) {
      await recordAuthEvent({ event: 'login_resume', ok: false, accountId: idle.accountId, email: idle.email, ip: meta.ip, ua: meta.ua });
      return { error: 'That password did not match.', resetPow: true };
    }
    const rotated = await rotateIdleSession(idle.sessionId, meta.ip, meta.ua);
    if (!rotated) return { error: 'Your session has ended. Sign in again.' };
    await setAccountSessionCookie(rotated.token, rotated.expiresAt);
    await recordAuthEvent({ event: 'login_resume', ok: true, accountId: idle.accountId, email: idle.email, ip: meta.ip, ua: meta.ua });
  } catch (e) {
    console.error('[auth] resume failed', e instanceof Error ? e.message : e);
    return { error: MSG.unavailable, resetPow: true };
  }
  revalidatePath('/', 'layout');
  redirect(next);
}

// ---------------------------------------------------------------- setup from the link

// The link carries the token in the URL fragment (#t=...), which browsers
// never send to a server or a proxy; the page posts it here in the body.

export async function setupCheckAction(token: string): Promise<{ ok: true; email: string; name: string; step: 'password' | 'authenticator' } | { ok: false; error: string }> {
  if (!isTokenShape(token)) return { ok: false, error: MSG.setupLink };
  try {
    const t = await findSetupToken(sha256Hex(token));
    if (!t) return { ok: false, error: MSG.setupLink };
    return { ok: true, email: t.email, name: t.name, step: 'password' };
  } catch {
    return { ok: false, error: MSG.unavailable };
  }
}

export interface SetupFactors { ok: true; otpauth: string; setupKey: string; qr: boolean[][] }

export async function setupPasswordAction(token: string, password: string, confirm: string): Promise<SetupFactors | { ok: false; error: string }> {
  if (!isTokenShape(token) || typeof password !== 'string' || typeof confirm !== 'string') return { ok: false, error: MSG.setupLink };
  const meta = await requestMeta();
  try {
    const t = await findSetupToken(sha256Hex(token));
    if (!t) return { ok: false, error: MSG.setupLink };
    if (password !== confirm) return { ok: false, error: 'The two passwords do not match.' };
    const policy = checkPasswordPolicy(password, { email: t.email, name: t.name, isCommon: await commonPasswordCheck() });
    if (!policy.ok) return { ok: false, error: policy.reason };
    const pwHash = await hashPassword(password);
    const seed = newTotpSecret();
    const sealKey = deriveKey(secret(), KEY_LABELS.totp);
    const accountId = await setupStoreFactors(sha256Hex(token), pwHash, (id) => sealSecret(sealKey, seed, id));
    if (!accountId) return { ok: false, error: MSG.setupLink };
    await recordAuthEvent({ event: 'setup_password', ok: true, accountId, email: t.email, ip: meta.ip, ua: meta.ua });
    const otpauth = otpauthUri({ secret: seed, account: t.email, issuer: ISSUER });
    const qr = encodeQr(otpauth, { ecc: 'M', border: 2 }).data;
    return { ok: true, otpauth, setupKey: formatSetupKey(seed), qr };
  } catch (e) {
    console.error('[auth] setup password failed', e instanceof Error ? e.message : e);
    return { ok: false, error: MSG.unavailable };
  }
}

export async function setupConfirmAction(token: string, code: string): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false; error: string }> {
  if (!isTokenShape(token) || typeof code !== 'string') return { ok: false, error: MSG.setupLink };
  const meta = await requestMeta();
  let codes: string[];
  try {
    const t = await findSetupToken(sha256Hex(token));
    if (!t || !t.hasFactors) return { ok: false, error: MSG.setupLink };
    // Same lockout as sign-in (setup_failed counts per email), so even the
    // link holder cannot brute-force the first code.
    if (await lockedOut(t.email, meta, t.accountId)) return { ok: false, error: MSG.locked };
    const account = await getAccountById(t.accountId);
    const key = account ? totpSecretFor(account) : null;
    const v = key ? verifyTotp(key, code, Date.now(), null) : { ok: false as const };
    if (!account || !v.ok) {
      await recordAuthEvent({ event: 'setup_failed', ok: false, accountId: t.accountId, email: t.email, ip: meta.ip, ua: meta.ua, detail: { reason: 'code' } });
      return { ok: false, error: 'That code did not match. Check that the authenticator entry says "The AI Atlas" and type the newest code.' };
    }
    codes = newRecoveryCodes();
    const done = await setupComplete(sha256Hex(token), account.id, v.step, codes.map((c) => hashRecoveryCode(normalizeRecoveryCode(c)!)));
    if (!done) return { ok: false, error: MSG.setupLink };
    const s = await createSession({ accountId: account.id, via: 'setup', ip: meta.ip, ua: meta.ua, maxHours: authConfig().sessionMaxHours });
    await setAccountSessionCookie(s.token, s.expiresAt);
    await recordAuthEvent({ event: 'setup_complete', ok: true, accountId: account.id, email: account.email, ip: meta.ip, ua: meta.ua });
  } catch (e) {
    console.error('[auth] setup confirm failed', e instanceof Error ? e.message : e);
    return { ok: false, error: MSG.unavailable };
  }
  revalidatePath('/', 'layout');
  return { ok: true, recoveryCodes: codes };
}

// ---------------------------------------------------------------- self-service (signed in)

// Full re-authentication (password + a fresh code) before changing a factor
// (ASVS 7.5.1). Failures count toward the same lockout as sign-in.
async function reauthenticate(fd: FormData, eventOnFail: 'password_change_failed'): Promise<
  { ok: true; account: AuthAccountRow; sessionId: string; meta: { ip: string; ua: string | null } } | { ok: false; error: string }
> {
  const session = await getSession();
  if (!session) return { ok: false, error: 'Sign in first.' };
  const meta = await requestMeta();
  if (await lockedOut(session.email, meta, session.accountId)) return { ok: false, error: MSG.locked };
  const account = await getAccountById(session.accountId);
  if (!account) return { ok: false, error: 'Sign in first.' };
  const pw = await passwordMatches(str(fd, 'current'), account);
  const codeOk = pw.ok ? await codeAccepted(account, str(fd, 'code')) : false;
  if (!pw.ok || !codeOk) {
    await recordAuthEvent({ event: eventOnFail, ok: false, accountId: account.id, email: account.email, ip: meta.ip, ua: meta.ua, detail: { factor: pw.ok ? 'code' : 'password' } });
    return { ok: false, error: pw.ok ? MSG.code : 'Your current password did not match.' };
  }
  return { ok: true, account, sessionId: session.sessionId, meta };
}

export async function changePasswordAction(_prev: FormResult, fd: FormData): Promise<FormResult> {
  try {
    const next = str(fd, 'next_password');
    if (next !== str(fd, 'confirm')) return { error: 'The two new passwords do not match.' };
    const r = await reauthenticate(fd, 'password_change_failed');
    if (!r.ok) return { error: r.error };
    const policy = checkPasswordPolicy(next, { email: r.account.email, name: r.account.name, isCommon: await commonPasswordCheck() });
    if (!policy.ok) return { error: policy.reason };
    await setPasswordHash(r.account.id, await hashPassword(next), { changed: true, keepSessionId: r.sessionId });
    await recordAuthEvent({ event: 'password_changed', ok: true, accountId: r.account.id, email: r.account.email, ip: r.meta.ip, ua: r.meta.ua });
    revalidatePath('/account');
    return { message: 'Password changed. Every other session was signed out.' };
  } catch (e) {
    console.error('[auth] change password failed', e instanceof Error ? e.message : e);
    return { error: MSG.unavailable };
  }
}

export async function regenerateRecoveryCodesAction(_prev: FormResult, fd: FormData): Promise<FormResult> {
  try {
    const r = await reauthenticate(fd, 'password_change_failed');
    if (!r.ok) return { error: r.error };
    const codes = newRecoveryCodes();
    await replaceRecoveryCodes(r.account.id, codes.map((c) => hashRecoveryCode(normalizeRecoveryCode(c)!)));
    await recordAuthEvent({ event: 'recovery_regenerated', ok: true, accountId: r.account.id, email: r.account.email, ip: r.meta.ip, ua: r.meta.ua });
    revalidatePath('/account');
    return { message: 'New recovery codes. The old ones no longer work.', codes };
  } catch (e) {
    console.error('[auth] regenerate codes failed', e instanceof Error ? e.message : e);
    return { error: MSG.unavailable };
  }
}

// One factor (the password) re-entered before ending other sessions (ASVS 7.5.2).
export async function signOutOtherSessionsAction(_prev: FormResult, fd: FormData): Promise<FormResult> {
  try {
    const session = await getSession();
    if (!session) return { error: 'Sign in first.' };
    const meta = await requestMeta();
    if (await lockedOut(session.email, meta, session.accountId)) return { error: MSG.locked };
    const account = await getAccountById(session.accountId);
    const pw = await passwordMatches(str(fd, 'current'), account);
    if (!pw.ok) {
      await recordAuthEvent({ event: 'password_change_failed', ok: false, accountId: session.accountId, email: session.email, ip: meta.ip, ua: meta.ua, detail: { factor: 'password', for: 'sign_out_others' } });
      return { error: 'Your current password did not match.' };
    }
    const n = await revokeAccountSessions(session.accountId, 'signed_out_others', session.sessionId);
    await recordAuthEvent({ event: 'sessions_revoked', ok: true, accountId: session.accountId, email: session.email, ip: meta.ip, ua: meta.ua, detail: { count: n, by: 'self' } });
    revalidatePath('/account');
    return { message: n ? `Signed out ${n} other session${n === 1 ? '' : 's'}.` : 'There were no other sessions.' };
  } catch (e) {
    console.error('[auth] sign out others failed', e instanceof Error ? e.message : e);
    return { error: MSG.unavailable };
  }
}
