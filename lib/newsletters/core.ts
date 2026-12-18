// PLAIN-NODE LOADABLE: the pure half of the newsletters (scripts/
// test-newsletters.mjs). Address checks, the sender name, the unsubscribe
// slot, retry rules. No lib/db, no fetch, no Node built-ins.

import { BRAND_NAME } from '../brand.ts';
import { NEWSLETTERS, UNSUBSCRIBE_SLOT, type NewsletterKey, type NewsletterMail } from './types.ts';

export const DEFAULT_ORIGIN = 'https://ai-atlas-pi.vercel.app';
export const MAX_ATTEMPTS = 3;
// The provider allows a couple of requests a second on the free plan.
export const SEND_PAUSE_MS = 600;

export type RecipientStatus = 'active' | 'paused' | 'unsubscribed';

const EMAIL_RE = /^[^\s@<>(),;:"[\]\\]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

// Lower-cased and trimmed, or null when it is not an address. A newline or a
// comma never passes, so a pasted list or an injected header cannot either.
export function normalizeEmail(raw: string): string | null {
  const e = (raw ?? '').trim().toLowerCase();
  if (e.length < 6 || e.length > 254 || !EMAIL_RE.test(e)) return null;
  return e;
}

export function cleanName(raw: string): string | null {
  const n = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return n || null;
}

export function originFrom(env: Record<string, string | undefined>): string {
  return (env.APP_BASE_URL || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

// The From line. A value that already carries a name is used as it is; a bare
// address gets the newsletter's name. Undefined = the sender's own default.
export function fromFor(key: NewsletterKey, env: Record<string, string | undefined>): string | undefined {
  const raw = (env.NEWSLETTER_FROM || env.AGENT_EMAIL_FROM || '').trim();
  if (!raw) return undefined;
  return raw.includes('<') ? raw : `${NEWSLETTERS[key].name} from ${BRAND_NAME} <${raw}>`;
}

export interface EmailSetup { key: boolean; domain: boolean }

// What is set up. The provider's shared onboarding address reaches only the
// account owner, so it does not count as a sending domain.
export function emailSetup(env: Record<string, string | undefined>): EmailSetup {
  const from = (env.NEWSLETTER_FROM || env.AGENT_EMAIL_FROM || '').toLowerCase();
  return {
    key: Boolean(env.RESEND_API_KEY?.trim()),
    domain: from.includes('@') && !/@resend\.dev\b/.test(from),
  };
}

// The page a person opens, and the address a mail client posts to.
export const unsubscribePage = (origin: string, token: string) => `${origin}/unsubscribe/${encodeURIComponent(token)}`;
export const unsubscribePost = (origin: string, token: string) => `${origin}/api/newsletters/unsubscribe?t=${encodeURIComponent(token)}`;

export function fillUnsubscribe(mail: Pick<NewsletterMail, 'html' | 'text'>, url: string): { html: string; text: string } {
  return { html: mail.html.split(UNSUBSCRIBE_SLOT).join(url), text: mail.text.split(UNSUBSCRIBE_SLOT).join(url) };
}

// RFC 8058 one-click: the mail client POSTs List-Unsubscribe=One-Click.
export function listHeaders(postUrl: string): Record<string, string> {
  return { 'List-Unsubscribe': `<${postUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
}

// Worth one more try in the same run: rate limits, provider trouble, a
// dropped connection. A refused address is not.
export function isTransient(error: string | null | undefined): boolean {
  const e = error ?? '';
  return /\bResend (429|5\d\d)\b/.test(e) || /abort|timed? ?out|fetch failed|network|ECONN|socket/i.test(e);
}

export const testSubject = (subject: string) => `[Test] ${subject}`;

// Provider errors in words the admin can act on.
export function plainError(error: string | null | undefined): string {
  const e = error ?? '';
  if (!e) return 'The email was not accepted.';
  if (/not configured/i.test(e)) return 'Email is not set up yet.';
  if (/only send testing emails|verify a domain|domain is not verified|not verified/i.test(e)) {
    return 'The sending domain is not verified yet, so only the email account owner can receive mail.';
  }
  if (/\b429\b/.test(e)) return /quota|daily|monthly/i.test(e) ? "The email plan's sending limit is used up." : 'The email service is busy. Try again in a minute.';
  if (/\b(401|403)\b/.test(e)) return 'The email service refused the key or the sender address.';
  if (/\b5\d\d\b/.test(e) || isTransient(e)) return 'The email service did not answer. Try again in a minute.';
  return 'The email service refused this message.';
}

// An issue is mailed only while it is news: rebuilding an old one never
// reaches anyone's inbox.
export function isCurrentIssue(day: string, now: Date, maxDays = 4): boolean {
  const t = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(t)) return false;
  const age = (now.getTime() - t) / 86_400_000;
  return age >= -1 && age < maxDays;
}
