import { getEditionForDay, getLatestEdition } from '../data/editions';
import { originFrom } from '../newsletters/core';
import { sendNewsletterIssue, type NewsletterSendResult } from '../newsletters/send';
import { editionMail } from './email-core';
import type { NewsletterMail } from '../newsletters/types';

// The Daily Edition's email. The scheduled press run calls sendEditionEmail
// after publishing; a manual run or a backfill never does, so a preview built
// before press time is not what people receive.

export async function latestEditionMail(origin: string): Promise<NewsletterMail | null> {
  const e = await getLatestEdition(true);
  return e ? editionMail(e, origin) : null;
}

export async function sendEditionEmail(day: string, deadlineAt: number): Promise<NewsletterSendResult | null> {
  const e = await getEditionForDay(day);
  const mail = e?.is_published ? editionMail(e, originFrom(process.env)) : null;
  return mail ? sendNewsletterIssue('edition', mail, { deadlineAt }) : null;
}
