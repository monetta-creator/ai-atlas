// Sign-in accounts from the command line (docs/auth.md, "Runbook"). For the
// maintainer with database access: the first admin, a locked-out admin, and
// short-lived sessions for local tooling (the eval and smoke scripts). Anyone
// who can run this already holds the database credentials, so it adds no new
// power; every command is still written to auth_events.
//
//   npx -y tsx scripts/accounts.mts list
//   npx -y tsx scripts/accounts.mts bootstrap --email you@example.com --name "Your Name" [--base https://host]
//   npx -y tsx scripts/accounts.mts reset --email you@example.com [--base https://host]
//   npx -y tsx scripts/accounts.mts unlock --email you@example.com
//   npx -y tsx scripts/accounts.mts disable --email you@example.com
//   npx -y tsx scripts/accounts.mts session --email you@example.com [--hours 4] [--prod]
//
// `session` prints a cookie line (name=value) for an ACTIVE admin or member,
// valid for --hours (default 4, max 12), exempt from the idle timeout so a
// long eval run is not cut off. --prod names the production cookie
// (__Host-atlas_session); without it, the localhost one (atlas_session).
// Treat the line like a password and delete it when done.

import path from 'node:path';
import { config } from 'dotenv';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
config({ path: path.join(REPO, '.env.local'), quiet: true });

const { normalizeEmail } = await import('../lib/accounts/core');
const { one, q } = await import('../lib/db');
const m = await import('../lib/mutations/accounts');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
function die(msg: string): never {
  console.error(msg);
  process.exit(1);
}
const base = (arg('base') ?? process.env.APP_BASE_URL ?? 'https://ai-atlas-kevin-michel-s-projects.vercel.app').replace(/\/+$/, '');
const setupHours = 72;

async function accountByEmail(raw: string | undefined) {
  const email = normalizeEmail(raw);
  if (!email) die('Give --email with a valid address.');
  const a = await one<{ id: string; email: string; name: string; role: string; status: string }>(
    `select id::text as id, email, name, role, status from accounts where email = $1`, [email]
  );
  if (!a) die(`No account for ${email}.`);
  return a;
}

const cmd = process.argv[2];
const cli = { ip: 'cli', ua: `scripts/accounts.mts ${cmd ?? ''}`.trim() };

if (cmd === 'list') {
  const rows = await q<{ email: string; name: string; role: string; status: string; last_login_at: string | null }>(
    `select email, name, role, status, last_login_at::text as last_login_at from accounts order by role, email`
  );
  if (!rows.length) console.log('No accounts yet.');
  for (const r of rows) console.log(`${r.role.padEnd(6)} ${r.status.padEnd(8)} ${r.email}  (${r.name})  last sign-in ${r.last_login_at ?? 'never'}`);
} else if (cmd === 'bootstrap') {
  const email = normalizeEmail(arg('email'));
  const name = (arg('name') ?? '').trim();
  if (!email || !name) die('bootstrap needs --email and --name.');
  const r = await m.createAccount({
    email, name, role: 'admin', createdBy: null, setupHours, keyDays: 90, authSecret: process.env.AUTH_SECRET ?? 'x'.repeat(32),
  });
  await m.recordAuthEvent({ event: 'cli_bootstrap', ok: true, accountId: r.accountId, email, ...cli });
  console.log(`Admin account created for ${email}. Open this link (once, within ${setupHours} hours) to set the password and authenticator:\n\n${base}/account/setup#t=${r.token}\n`);
} else if (cmd === 'reset') {
  const a = await accountByEmail(arg('email'));
  const r = await m.resetAccount(a.id, null, setupHours);
  if (!r) die('Reset failed.');
  await m.recordAuthEvent({ event: 'account_reset', ok: true, accountId: a.id, email: a.email, ...cli, detail: { by: 'cli' } });
  console.log(`Reset ${a.email}: password, authenticator, recovery codes and sessions cleared. New setup link:\n\n${base}/account/setup#t=${r.token}\n`);
} else if (cmd === 'unlock') {
  const a = await accountByEmail(arg('email'));
  await m.recordAuthEvent({ event: 'unlock', ok: true, accountId: a.id, email: a.email, ...cli, detail: { by: 'cli' } });
  console.log(`Unlocked ${a.email}.`);
} else if (cmd === 'disable') {
  const a = await accountByEmail(arg('email'));
  await m.setAccountDisabled(a.id, true);
  await m.recordAuthEvent({ event: 'account_disabled', ok: true, accountId: a.id, email: a.email, ...cli, detail: { by: 'cli' } });
  console.log(`Disabled ${a.email} and ended every session.`);
} else if (cmd === 'session') {
  const a = await accountByEmail(arg('email'));
  if (a.status !== 'active') die(`${a.email} is ${a.status}; only an active account can hold a session.`);
  const hours = Math.min(Math.max(Number(arg('hours') ?? 4) || 4, 1), 12);
  const s = await m.createSession({ accountId: a.id, via: 'cli', ip: cli.ip, ua: cli.ua, maxHours: hours, idleExempt: true });
  await m.recordAuthEvent({ event: 'cli_session', ok: true, accountId: a.id, email: a.email, ...cli, detail: { hours } });
  const name = process.argv.includes('--prod') ? '__Host-atlas_session' : 'atlas_session';
  console.log(`${name}=${s.token}`);
  console.error(`(session for ${a.email}, ${a.role}, expires ${s.expiresAt.toISOString()})`);
} else {
  die('usage: npx -y tsx scripts/accounts.mts list | bootstrap --email --name | reset --email | unlock --email | disable --email | session --email [--hours N] [--prod]');
}
process.exit(0);
