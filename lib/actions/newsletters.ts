'use server';

import { revalidatePath } from 'next/cache';
import { UUID_RE, requireAdmin, str } from './shared';
import {
  addNewsletterRecipient, removeNewsletterRecipient, setNewsletterRecipientStatus, setNewsletterSubscription,
} from '../mutations/newsletters';
import { cleanName, normalizeEmail } from '../newsletters/core';
import { latestMail } from '../newsletters/registry';
import { sendNewsletterTest } from '../newsletters/send';
import { NEWSLETTERS, NEWSLETTER_KEYS, isNewsletterKey } from '../newsletters/types';
import { dateLabel } from '../format';

// ---- The /newsletters/people panel ---------------------------------------------------
// Every action re-checks the admin session and returns its outcome as data, so
// the panel can say what happened next to the person it happened to.

export type NewsletterActionResult = { ok: boolean; message: string };

const said = (ok: boolean, message: string): NewsletterActionResult => ({ ok, message });
const done = (message: string) => { revalidatePath('/newsletters/people'); return said(true, message); };

async function guard(id: string): Promise<void> {
  await requireAdmin();
  if (!UUID_RE.test(id)) throw new Error('Bad person id.');
}

export async function addNewsletterPersonAction(fd: FormData): Promise<NewsletterActionResult> {
  await requireAdmin();
  const email = normalizeEmail(str(fd, 'email'));
  if (!email) return said(false, 'Enter one email address, like name@company.com.');
  const keys = NEWSLETTER_KEYS.filter((k) => fd.get(k) === 'on');
  if (!keys.length) return said(false, 'Pick at least one newsletter.');
  const r = await addNewsletterRecipient(email, cleanName(str(fd, 'name')), keys);
  if (r.added) return done(`Added ${email}.`);
  if (r.status === 'unsubscribed') {
    const when = dateLabel(r.unsubscribedAt);
    return said(false, `${email} unsubscribed${when ? ` on ${when}` : ''}, so nothing changed. If they ask to come back, use Resubscribe on their row.`);
  }
  return said(false, `${email} is already on the list${r.status === 'paused' ? ', paused' : ''}. Change what they get on their row.`);
}

export async function setNewsletterSubscriptionAction(id: string, key: string, on: boolean): Promise<NewsletterActionResult> {
  await guard(id);
  if (!isNewsletterKey(key)) throw new Error('Unknown newsletter.');
  await setNewsletterSubscription(id, key, on === true);
  return done(on ? `They'll get ${NEWSLETTERS[key].name} from the next issue.` : `${NEWSLETTERS[key].name} is off for them.`);
}

const MOVES = {
  pause: { from: 'active', to: 'paused', message: 'Paused. They get nothing until you resume.' },
  resume: { from: 'paused', to: 'active', message: 'Resumed from the next issue.' },
  resubscribe: { from: 'unsubscribed', to: 'active', message: 'Subscribed again from the next issue.' },
} as const;
export type NewsletterMove = keyof typeof MOVES;

export async function moveNewsletterPersonAction(id: string, move: NewsletterMove): Promise<NewsletterActionResult> {
  await guard(id);
  if (!Object.hasOwn(MOVES, move)) throw new Error('Unknown change.');
  const m = MOVES[move];
  const moved = await setNewsletterRecipientStatus(id, m.from, m.to);
  if (!moved) { revalidatePath('/newsletters/people'); return said(false, 'Their status changed in the meantime. Check the row and try again.'); }
  return done(m.message);
}

export async function removeNewsletterPersonAction(id: string): Promise<NewsletterActionResult> {
  await guard(id);
  await removeNewsletterRecipient(id);
  return done('Removed.');
}

export async function sendNewsletterTestAction(id: string, key: string): Promise<NewsletterActionResult> {
  await guard(id);
  if (!isNewsletterKey(key)) throw new Error('Unknown newsletter.');
  try {
    const mail = await latestMail(key);
    if (!mail) return said(false, `${NEWSLETTERS[key].name} has no published issue yet.`);
    const r = await sendNewsletterTest(key, mail, id);
    revalidatePath('/newsletters/people');
    return r.ok ? said(true, `Test sent to ${r.email}. If it doesn't arrive, check their junk folder.`) : said(false, r.error);
  } catch (e) {
    console.error(`[newsletters] test: ${e instanceof Error ? e.message : 'error'}`);
    return said(false, 'The test could not be sent. Try again in a minute.');
  }
}
