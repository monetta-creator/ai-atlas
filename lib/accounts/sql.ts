// The SQL that decides who is signed in and who is locked out, as plain
// constants so scripts/test-accounts-db.mjs can run the exact statements the
// app runs (inside a rolled-back transaction) under plain Node. No imports.

// The failure events that count toward a lockout.
// password_change_failed counts too: a hijacked session must not become a
// password-guessing oracle through the change-password form.
export const FAILURE_EVENTS = ['login_password', 'login_code', 'login_recovery', 'login_resume', 'password_change_failed'];
// setup_failed counts too: a wrong first code on a setup link is a guess at
// the authenticator, so a link holder cannot brute-force step 3 either.
export const SETUP_FAILURE_EVENTS = ['setup_failed'];

// What counts toward the per-address limit: real credential guesses only.
// A failed robot check costs a client nothing to send (no work solved), so
// counting it would let anyone on a shared network (one office egress
// address) lock everyone there out with junk requests; 'locked' rows would
// also extend a lock forever. Both are logged, neither counts here.
export const IP_FAILURE_EVENTS = [...FAILURE_EVENTS, 'setup_failed', 'legacy_admin_login'];

// Failures for one email inside the window, counted only since the last
// success or admin unlock/reset for that email. $1 email, $2 window minutes.
export const SQL_EMAIL_FAILURES = `
  with anchor as (
    select coalesce(max(at), '-infinity'::timestamptz) as t
      from auth_events
     where email = $1
       and ((ok and event in ('login_code', 'login_recovery', 'login_resume', 'setup_complete'))
            or event in ('unlock', 'account_reset'))
  )
  select count(*)::int as n
    from auth_events, anchor
   where auth_events.email = $1
     and not auth_events.ok
     and auth_events.event = any($3::text[])
     and auth_events.at > greatest(anchor.t, now() - make_interval(mins => $2::int))`;

// Credential failures from one client address inside the window (see
// IP_FAILURE_EVENTS for what counts). $1 ip, $2 minutes, $3 events.
export const SQL_IP_FAILURES = `
  select count(*)::int as n
    from auth_events
   where ip = $1 and not ok and event = any($3::text[]) and at > now() - make_interval(mins => $2::int)`;

// The session behind a cookie token hash, with its account. Timing (idle,
// overall) is decided in code by sessionState() so it is unit-tested.
export const SQL_SESSION_BY_HASH = `
  select s.id::text as session_id, s.account_id::text as account_id,
         s.created_at, s.mfa_at, s.last_seen_at, s.expires_at, s.idle_exempt, s.revoked_at, s.via,
         a.email, a.name, a.role, a.status, a.portal_key_id::text as portal_key_id
    from account_sessions s
    join accounts a on a.id = s.account_id
   where s.token_hash = $1`;

// Is there an admin who has finished setup? While there is none, the old
// shared ADMIN_PASSWORD login keeps working so the first admin can be added.
export const SQL_ENROLLED_ADMIN_EXISTS = `
  select exists (select 1 from accounts where role = 'admin' and status = 'active') as yes`;

// Records a robot-check challenge as spent. Returns a row only the first
// time, so a replayed challenge yields nothing. $1 challenge, $2 expires_at.
export const SQL_SPEND_POW = `
  insert into auth_pow_spent (challenge, expires_at) values ($1, $2)
  on conflict (challenge) do nothing
  returning challenge`;

// Keeps at most $2 live sessions for an account, revoking the oldest.
export const SQL_TRIM_SESSIONS = `
  update account_sessions set revoked_at = now(), revoked_reason = 'session_cap'
   where id in (
     select id from account_sessions
      where account_id = $1::uuid and revoked_at is null and expires_at > now()
      order by created_at desc
      offset $2::int
   )`;
