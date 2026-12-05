# Sign-in accounts

Admin-provisioned accounts with email, password, and an authenticator-app code (migration `0088_accounts.sql`). Built to OWASP ASVS 5.0 Level 2 for authentication (V6) and session management (V7), with NIST SP 800-63B-4 AAL2 as the reference for timeouts, passwords, and OTP verification. Deviations are listed with their reasons in "Deviations" below.

No outside service is involved: no identity provider, no CAPTCHA vendor, no email or SMS sender. Everything runs in the app (Vercel) and the database (Supabase).

## Who can do what

| Tier | How you get it | Sees |
|---|---|---|
| Guest | no sign-in | the public layer |
| Member | an account with role `member` | the keyholder tier: Ask, key-gated datasets, tooling reports, Scout tools |
| Admin | an account with role `admin` | the personal layer and every console |
| Access key (unchanged) | an `atlas_` key from `/access`, as a cookie or a header | the keyholder tier (scripts, the external-scan importer) |

A member reaches the keyholder tier through an access-key row created with the account (`accounts.portal_key_id`; the key itself is never shown and only its hash exists). Every per-key budget, usage row, saved view, and the key's expiry and Revoke apply to the member unchanged.

## Files

- `lib/accounts/core.ts`: pure crypto and decisions (scrypt, TOTP, AES-GCM sealing, the robot check, recovery codes, pending-step token, session and lockout rules). Tested by `scripts/test-accounts.mjs`.
- `lib/accounts/sql.ts`: the lockout, session, and robot-check SQL as constants. Tested against the live schema, rolled back, by `scripts/test-accounts-db.mjs`.
- `lib/accounts/server.ts`: session resolution from the cookie, the enrolled-admin check, failure counts, login-path reads.
- `lib/accounts/blocklist.ts` + generated `blocklist-data.ts` (from `scripts/build-password-blocklist.mjs`).
- `lib/mutations/accounts.ts`: the only writer.
- `lib/actions/signin.ts`: public flows (password step, code step, idle resume, setup, self-service). `lib/actions/accounts.ts`: admin console actions. `app/login/actions.ts`: the legacy password, guest, sign-out.
- `lib/data/accounts.ts`: console and account-page reads.
- Pages: `/login`, `/login/verify`, `/account/setup`, `/account`, and the People section of `/access`.
- `lib/auth.ts`: `isAdmin()`, `isPortal()`, cookie helpers. `lib/portal/identity.ts` resolves a member session to its key.
- `scripts/accounts.mts`: the database-side CLI (runbook below).

## Flows

**Provisioning.** An admin adds a name, email, and role in `/access` (People). The server creates the account (`invited`) and a setup token (256 bits; only `sha256(token)` is stored; valid 72 hours, single use; issuing a new one revokes older unused ones) and shows the link once: `/account/setup#t=<token>`. The admin sends it by work email or chat. The token rides in the URL fragment, which browsers never send to a server or proxy; the page reads it, removes it from the address bar, and posts it in a request body.

**Setup.** (1) The link is checked. (2) The person chooses a password (policy below); the server stores its scrypt hash and a fresh 160-bit TOTP seed, sealed, and returns the QR code and the typed key. (3) The person enters a code from the app; the server verifies it, burns the link, activates the account, issues ten recovery codes (shown once), ends any older session, and signs the person in. Steps 2 and 3 re-check the token every time.

**Sign-in.** Step 1: email, password, robot check. The robot check is verified and spent first, then the lockout is checked, then the password (an unknown or inactive account is checked against a dummy scrypt hash, so every path costs the same). On success the browser gets a pending-step cookie (HMAC-signed, 5 minutes, carries a fingerprint of the password hash so a reset in between voids it). Step 2: a 6-digit code, or a recovery code. The code must match the current 30-second step or one either side and be newer than the last accepted step; the step is claimed with one conditional UPDATE, so two racing requests with the same code cannot both pass. A recovery code is consumed with one conditional UPDATE. Success creates a session and lands on `next` (a same-origin path only), or on `/account` after a recovery code.

**Continue after inactivity.** A session past its idle timeout but inside its overall lifetime can continue with the password alone (NIST 800-63B-4 2.2.3), with the robot check and lockout. This issues a new token on a new row that keeps the original sign-in time and overall expiry: the password never extends a session beyond its full two-factor lifetime.

**Recovery.** Lost phone with codes saved: sign in with a recovery code, then ask the admin for a reset. Lost phone and codes, or forgotten password: the admin confirms who is asking out of band (a call, in person) and issues a new setup link, which clears the password, authenticator, recovery codes, and every session (ASVS 6.4.3, 6.4.4). There is no self-service email reset because there is no email channel and no way to send one without a vendor.

**Self-service** (`/account`): change password (current password plus a fresh code; ends every other session), new recovery codes (password plus code), sign out other sessions (password), and the account's own recent sign-in activity.

**Sign-out** revokes the session row on the server, then clears the cookies. Admins can sign out one person everywhere or every account at once.

## The legacy password (bootstrap window)

`ADMIN_PASSWORD` and its cookie (`atlas_admin`, a signed constant) are honored only while no admin account is active (`SQL_ENROLLED_ADMIN_EXISTS`). That window exists so the first admin can sign in the old way and add themselves in `/access`. The moment any admin account finishes setup, the password form disappears, `loginAdmin` refuses, and every old `atlas_admin` cookie stops working everywhere, `isPortal()` included. While the window is open, the legacy form carries the same robot check and per-address lockout, and every attempt is logged. After the first admin is set up, delete `ADMIN_PASSWORD` from the hosting environment.

## Cryptography and storage

| Item | How |
|---|---|
| Password | scrypt N=2^17, r=8, p=1, 16-byte salt, 32-byte output (OWASP), stored with its parameters; NFKC-normalized before hashing, never trimmed, case-folded or truncated; rehashed on sign-in if the parameters rise. Input over 1,024 UTF-16 units is refused before normalizing or hashing; a stored hash whose cost is outside 2^10 to 2^18 and r up to 16 (at most 512 MiB) is refused without hashing, so a tampered row cannot exhaust memory |
| TOTP seed | 160 random bits; AES-256-GCM with a 96-bit random IV, the account id as associated data (a sealed seed copied to another row fails); key derived with HKDF-SHA256 from `AUTH_SECRET` under its own label |
| Session token | 256 random bits in the cookie; `sha256` in `account_sessions` |
| Setup token | 256 random bits in the link fragment; `sha256` stored |
| Recovery codes | ten codes of 25 base32 characters (125 bits each); `sha256` stored (ASVS 6.5.2 allows a plain hash at 112+ bits) |
| Pending step | HMAC-SHA256 over account id, expiry, password fingerprint, nonce |
| Robot check | HMAC-SHA256 signature over the challenge |

Every keyed primitive uses its own HKDF-derived key (`KEY_LABELS` in `core.ts`), never `AUTH_SECRET` directly. Comparisons of secrets are constant-time. Randomness is `crypto.randomBytes`.

**Rotating `AUTH_SECRET`** signs everyone out of the old cookie roles (as before), voids pending steps and robot-check challenges, and makes every sealed TOTP seed unreadable: every account then needs a reset (new setup link). Sessions themselves are database rows and survive, but the second step cannot be completed until a reset. Rotate only with that in mind.

## Passwords

- 12 to 128 characters (Unicode code points); any characters; no composition rules; no forced rotation (ASVS 6.2.1, 6.2.5, 6.2.9, 6.2.10). 12 rather than 15 because a password never stands alone here (NIST allows 8 within MFA; ASVS recommends 15).
- Refused if it appears in the offline blocklist: 72,957 common and breached passwords of 12+ characters from SecLists (NCSC top 100k, Pwdb top 1M, xato top 1M), compared lowercased (ASVS 6.2.4, 6.2.12). Refreshed by `scripts/build-password-blocklist.mjs`.
- Refused if it has two or fewer distinct characters.
- Context words (ASVS 6.1.2, 6.2.11): refused if it contains any of these and has fewer than 8 other characters: `atlas`, `aiatlas`, `theaiatlas`, `password`, `passw0rd`, `welcome`, `letmein`, `qwerty`, the email's local part (with and without separators, and each piece of 4+ characters), and each part of the person's name of 4+ characters.
- Rejections say why and give guidance. Paste, password managers, and autofill work; the form has a show-password toggle (ASVS 6.2.6, 6.2.7).

## Sessions

- Overall lifetime: 24 hours from the full two-factor sign-in (`AUTH_SESSION_MAX_HOURS`, 1 to 168). Idle timeout: 60 minutes (`AUTH_SESSION_IDLE_MINUTES`, 5 to 1440). Both follow NIST 800-63B-4 2.2.3 by default. After the idle timeout the password alone continues the session (above); after the overall timeout a full sign-in is required.
- Activity refreshes `last_seen_at` at most every 2 minutes (written after the response).
- At most 10 live sessions per account; signing in an eleventh revokes the oldest (ASVS 7.1.2).
- Cookie: `__Host-atlas_session` in production (Secure, HttpOnly, SameSite=Lax, Path=/, no Domain), `atlas_session` on localhost. It holds only the opaque token. Lax rather than Strict so a link from a work chat arrives signed in; every state-changing request is a server action, which Next.js only accepts as a same-origin POST (Origin checked against Host).
- A new token is issued at every sign-in and continuation (ASVS 7.2.4). Disabling or resetting an account, changing the password, and setup end the other sessions (ASVS 7.4.2, 7.4.3).
- Every check reads the session row (ASVS 7.2.1); a malformed cookie, unknown hash, revoked or expired row, non-active account, or database error reads as signed out.

## Anti-automation and lockout (ASVS 6.1.1, 6.3.1)

- **Robot check.** A proof of work in the style of ALTCHA: the server signs a challenge whose answer is a secret number up to 150,000 (`AUTH_POW_MAX_NUMBER`); the browser finds it by hashing (a fraction of a second); the server verifies it with one HMAC and one hash and records it as spent (`auth_pow_spent`), so each challenge works once and expires in 10 minutes. It runs before the password is checked, so every guess costs the guesser CPU and a fresh challenge, and the server's scrypt cost is never spent on a request without one. It is a cost, not a bot detector: a determined script can still solve it, which is why the lockout below exists.
- **Per account.** 5 failed sign-in steps (password, code, recovery code, continuation, or a failed password check on the account page) within 15 minutes, counted since the last completed sign-in or admin unlock, lock that email for the rest of the window. Failures are counted from `auth_events` by the email typed, whether or not an account exists, so the lock behaves the same for unknown emails and reveals nothing. A password success alone does not clear the count; only a completed two-factor sign-in, an unlock, or a reset does.
- **Per network address.** 30 credential failures (wrong password, code, recovery code, setup code, or legacy password) within 15 minutes block that address. Failed robot checks and "locked" notices are logged but do not count: they cost a client nothing to send, so counting them would let anyone behind a shared office address lock everyone there out with junk requests, and a lock would extend itself. The address is the first `X-Forwarded-For` hop, which Vercel overwrites with the connecting client's address (a client-sent value is not forwarded); behind a proxy that passes the header through, this limit would be spoofable, and the per-account limit does not depend on it.
- **Setup code.** Wrong codes on the setup page count toward the same per-account lock (`setup_failed`), so even a link holder cannot brute-force the first code.
- **Malicious lockout.** Someone who knows an email can keep it locked by failing 5 times every 15 minutes, paying a robot check per attempt. The lock clears itself; an admin can unlock from `/access` or `scripts/accounts.mts unlock`; the attempts are visible in the sign-in activity log with their addresses. Accepted for a small, admin-provisioned user base.
- These counts live in Postgres, so they hold across serverless instances (the older in-memory limiter in `lib/rate-limit.ts` does not).
- Messages never reveal whether an email has an account.

## Authentication pathways (ASVS 6.1.3, 6.3.4)

| Pathway | Strength | Controls |
|---|---|---|
| Account sign-in (password + TOTP) | two factors | robot check, lockout, audit log |
| Account sign-in (password + recovery code) | two factors | same; the code is consumed; lands on `/account` with a notice |
| Continue after inactivity (password + live session cookie) | two factors (session secret + password) | robot check, lockout; cannot extend the overall lifetime |
| Setup link | possession of the link, then password + first code | 72 h, single use, fragment-only, revoked by any reissue |
| Legacy `ADMIN_PASSWORD` | one factor | only until the first admin account is active; robot check, per-address lockout, logged |
| Access key (cookie via `/datasets/enter`, or `Authorization`/`X-Atlas-Key` header) | one bearer secret | unchanged: per-person, revocable, 90-day expiry; keyholder tier only, never admin |
| Share link (`/share?t=`) | none | sets the guest flag only |
| `scripts/accounts.mts session` | database credentials | an active account only, 1 to 12 hours, logged as `cli_session` |
| MCP admin token, `CRON_SECRET` | bearer secrets | unchanged; outside this system (`lib/mcp/`, `lib/cron/`) |

## Audit log

`auth_events` records every attempt and change: the event, success or failure, account, email typed, network address, user-agent, and detail (never a password, code, or token). It is append-only from the app, kept indefinitely, admin-only (`/access`, "Sign-in activity"), and each person sees their own recent activity on `/account`.

## Deviations (ASVS 7.1.1 asks for these to be written down)

1. **No phishing-resistant option** (NIST 800-63B-4 2.2.2 says AAL2 verifiers SHALL offer one). TOTP and passwords can be phished. Passkeys (WebAuthn) are the follow-up that closes this.
2. **No out-of-band notification** of resets, new recovery codes, or setup (NIST 4.6). There is no email or SMS channel by design. Mitigation: every such event is in the audit log, each person's recent activity is on `/account`, and resets are performed by the admin after confirming the person out of band.
3. **TOTP window of one step either side** (ASVS 6.5.5 asks for a 30-second lifetime). Allows for phone clock drift and typing time; each code still works only once.
4. **Setup links live 72 hours** (NIST's 10 minutes is for cross-device binding codes). The link is single use, fragment-only, revocable, and useless once the account is set up; the person may not see it for a day.
5. **Minimum password length 12, not 15.** Always combined with a second factor.
6. **No breached-password API.** The blocklist is offline (no third party).
7. **NFKC, not NFC.** Passwords are normalized with NFKC (NIST permits it), which also folds compatibility forms (a ligature "fi", fullwidth digits) into their plain forms. Set and verify use the same normalization, so a password always verifies on the keyboard it was set on and on others.
8. **Context words shorter than 4 characters are not checked** (a 3-letter email local part or name), to avoid refusing ordinary words that contain them. The rule refuses a password only when fewer than 8 other characters remain.

## Reviews

Two adversarial reviews ran on the first build (Trail of Bits differential-review and fp-check methodology), one on the crypto core and one on the web, session, and gating code. Neither found an authentication or authorization bypass. Fixed from them: the per-address lock counted free robot-check failures (a shared-office lockout); the setup code step had no attempt limit; resetting an admin lacked the last-active-admin guard that disabling has; `verifyPassword` had no input-length cap and accepted stored hash costs up to about 8 GB of memory; the blocklist stopped at 64 characters while the policy allows 128.

## Configuration

| Env | Default | Range |
|---|---|---|
| `AUTH_SECRET` | required | 32+ characters |
| `AUTH_SESSION_MAX_HOURS` | 24 | 1-168 |
| `AUTH_SESSION_IDLE_MINUTES` | 60 | 5-1440 |
| `AUTH_SETUP_LINK_HOURS` | 72 | 1-168 |
| `AUTH_POW_MAX_NUMBER` | 150000 | 1000-2000000 |
| `APP_BASE_URL` | the request's own origin | used to build setup links |
| `PORTAL_KEY_DEFAULT_DAYS` | 90 | a member's access validity |

## Runbook

- **First admin.** Sign in at `/login` with the maintainer password (still open), open `/access`, add yourself with role Admin, open the setup link on the device you will use, scan the QR code, save the recovery codes. The maintainer password then stops working; delete `ADMIN_PASSWORD` from the hosting environment. Without a browser session: `npx -y tsx scripts/accounts.mts bootstrap --email you@example.com --name "Your Name"` prints the same link.
- **Add a person.** `/access` > People > Add person. Send the link yourself. Member is the default role.
- **Lost phone or forgotten password.** Confirm who is asking out of band, then `/access` > New setup link. For your own admin account: another admin does it, or `scripts/accounts.mts reset --email ...`.
- **Suspected compromise.** Disable the account (ends every session at once), review "Sign-in activity" for its address and times, then reset and re-enable.
- **Someone leaves.** Disable. The member's access key can also be revoked in the Keys list.
- **Locked out by failed attempts.** Wait 15 minutes, or Unlock in `/access`, or `scripts/accounts.mts unlock --email ...`.
- **A session for local tooling** (eval and smoke scripts): `npx -y tsx scripts/accounts.mts session --email you@example.com --hours 4 > private/redo/build/admin-cookie.txt` (add `--prod` to target production). Delete the file when done.

## Verification

- `node scripts/test-accounts.mjs`: RFC 6238 and RFC 4226 vectors, RFC 4648 base32 vectors, replay guard, scrypt, password policy, sealing tamper checks, robot-check forgery and expiry, pending-step tampering, session and lockout rules.
- `node scripts/test-accounts-db.mjs`: constraints, cascade, RLS, and the exact lockout, session, and robot-check SQL against the live schema in a rolled-back transaction.
- Both run in `npm test`.
