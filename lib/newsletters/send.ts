import { sendEmail } from '../email/resend';
import { dueNewsletterRecipients, getNewsletterRecipient } from '../data/newsletters';
import { claimNewsletterSend, finishNewsletterSend, recordTestSend } from '../mutations/newsletters';
import {
  SEND_PAUSE_MS, emailSetup, fillUnsubscribe, fromFor, isTransient, listHeaders, originFrom, plainError, testSubject,
  unsubscribePage, unsubscribePost,
} from './core';
import type { NewsletterKey, NewsletterMail } from './types';

// Sends one issue to everyone subscribed to it, one email per person. Safe to
// call again for the same issue: each person's row is claimed before the
// provider is called, so a later call picks up only people not yet mailed and
// failures with attempts left.

export interface NewsletterSendResult {
  sent: number;
  failed: number;
  skipped: number;      // already mailed, held by another run, or out of time
  configured: boolean;  // false = no email key; nothing was claimed
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SEND_HEADROOM_MS = 12_000; // one provider call is bounded at 10s

async function deliver(key: NewsletterKey, mail: NewsletterMail, person: { email: string; token: string }, sendId: string, test = false) {
  const origin = originFrom(process.env);
  const body = fillUnsubscribe(mail, unsubscribePage(origin, person.token));
  return sendEmail({
    to: person.email,
    subject: test ? testSubject(mail.subject) : mail.subject,
    html: body.html,
    text: body.text,
    images: mail.images,
    from: fromFor(key, process.env),
    replyTo: process.env.NEWSLETTER_REPLY_TO?.trim() || undefined,
    headers: listHeaders(unsubscribePost(origin, person.token)),
    idempotencyKey: `newsletter-${sendId}`,
  });
}

export async function sendNewsletterIssue(
  key: NewsletterKey, mail: NewsletterMail, opts: { deadlineAt?: number } = {}
): Promise<NewsletterSendResult> {
  const out: NewsletterSendResult = { sent: 0, failed: 0, skipped: 0, configured: emailSetup(process.env).key };
  if (!out.configured) return out;
  const people = await dueNewsletterRecipients(key);
  const outOfTime = () => opts.deadlineAt !== undefined && Date.now() + SEND_HEADROOM_MS > opts.deadlineAt;

  for (let i = 0; i < people.length; i += 1) {
    if (outOfTime()) { out.skipped += people.length - i; break; }
    let sendId: string | null = null;
    try {
      sendId = await claimNewsletterSend(key, mail.issueKey, people[i].id);
      if (!sendId) { out.skipped += 1; continue; }
      let r = await deliver(key, mail, people[i], sendId);
      if (!r.ok && isTransient(r.error) && !outOfTime()) {
        await sleep(SEND_PAUSE_MS * 3);
        r = await deliver(key, mail, people[i], sendId);
      }
      await finishNewsletterSend(sendId, { ok: r.ok, providerId: r.id, error: r.error });
      if (r.ok) out.sent += 1; else out.failed += 1;
    } catch (e) {
      // One bad row never stops the rest. The claim stays 'sending' and can be
      // taken over after 15 minutes.
      out.failed += 1;
      console.error(`[newsletters] ${key} ${mail.issueKey}: ${e instanceof Error ? e.message : 'send error'}`);
    }
    if (i < people.length - 1) await sleep(SEND_PAUSE_MS);
  }
  return out;
}

// The panel's Send Test: the latest issue, to one person, outside the
// once-per-issue rule. Anyone who unsubscribed is refused.
export async function sendNewsletterTest(key: NewsletterKey, mail: NewsletterMail, recipientId: string): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  if (!emailSetup(process.env).key) return { ok: false, error: plainError('Resend not configured') };
  const person = await getNewsletterRecipient(recipientId);
  if (!person) return { ok: false, error: 'That person is no longer on the list.' };
  if (person.status === 'unsubscribed') return { ok: false, error: 'They unsubscribed, so no test was sent.' };
  const sendId = await recordTestSend(key, mail.issueKey, person.id, person.email);
  const r = await deliver(key, mail, person, sendId, true);
  await finishNewsletterSend(sendId, { ok: r.ok, providerId: r.id, error: r.error });
  return r.ok ? { ok: true, email: person.email } : { ok: false, error: plainError(r.error) };
}
