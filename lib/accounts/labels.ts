// Plain-words labels for auth_events codes (pure; safe in server and client).

const EVENT_WORDS: Record<string, { ok: string; fail?: string }> = {
  login_password: { ok: 'Password accepted', fail: 'Wrong password' },
  login_code: { ok: 'Signed in', fail: 'Wrong code' },
  login_recovery: { ok: 'Signed in with a recovery code', fail: 'Wrong recovery code' },
  login_resume: { ok: 'Continued after inactivity', fail: 'Wrong password' },
  password_changed: { ok: 'Password changed' },
  recovery_regenerated: { ok: 'New recovery codes' },
  setup_complete: { ok: 'Account set up' },
  sessions_revoked: { ok: 'Sessions signed out' },
  account_reset: { ok: 'Sign-in reset by an admin' },
  locked: { ok: 'Locked after too many attempts' },
  logout: { ok: 'Signed out' },
};

export function eventWords(event: string, ok: boolean): string {
  const w = EVENT_WORDS[event];
  if (!w) return event;
  return ok ? w.ok : w.fail ?? w.ok;
}

// "2026-12-05 14:03" from a Postgres timestamptz cast to text.
export function stamp(iso: string): string {
  return iso.slice(0, 16).replace('T', ' ');
}
