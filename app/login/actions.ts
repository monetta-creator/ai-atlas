'use server';

import { redirect } from 'next/navigation';
import { checkPassword, clearSession, legacyAdminAllowed, setAdminSession, setGuestSession } from '@/lib/auth';
import { deriveKey, isLocked, KEY_LABELS, parsePowSolution, verifyPow } from '@/lib/accounts/core';
import { authConfig, failureCounts, getSession, requestMeta } from '@/lib/accounts/server';
import { recordAuthEvent, spendPow } from '@/lib/mutations/accounts';

// The shared-password admin sign-in (ADMIN_PASSWORD). Open ONLY until the
// first admin account finishes setup (legacyAdminAllowed), so that admin can
// be added from /access; refused for good after that. While open it carries
// the same robot check and per-address lockout as account sign-in, and every
// attempt is in auth_events.
export async function loginAdmin(formData: FormData) {
  if (!(await legacyAdminAllowed())) redirect('/login?error=closed');
  const meta = await requestMeta();
  const sol = verifyPow(deriveKey(process.env.AUTH_SECRET, KEY_LABELS.pow), parsePowSolution(formData.get('pow')), Date.now(), authConfig().powMaxNumber);
  if (!sol.ok || !(await spendPow(sol.challenge, sol.expiresAt))) {
    await recordAuthEvent({ event: 'pow_failed', ok: false, ip: meta.ip, ua: meta.ua, detail: { form: 'legacy' } });
    redirect('/login?error=robot');
  }
  const counts = await failureCounts(null, meta.ip);
  if (isLocked(0, counts.ip)) {
    await recordAuthEvent({ event: 'locked', ok: false, ip: meta.ip, ua: meta.ua, detail: { form: 'legacy' } });
    redirect('/login?error=locked');
  }
  const password = String(formData.get('password') ?? '');
  if (!checkPassword(password)) {
    await recordAuthEvent({ event: 'legacy_admin_login', ok: false, ip: meta.ip, ua: meta.ua });
    redirect('/login?error=1');
  }
  await recordAuthEvent({ event: 'legacy_admin_login', ok: true, ip: meta.ip, ua: meta.ua });
  await setAdminSession();
  redirect('/');
}

export async function enterAsGuest() {
  await setGuestSession();
  redirect('/');
}

export async function logout() {
  const s = await getSession();
  if (s) {
    const meta = await requestMeta();
    await recordAuthEvent({ event: 'logout', ok: true, accountId: s.accountId, email: s.email, ip: meta.ip, ua: meta.ua });
  }
  await clearSession();
  redirect('/login');
}
