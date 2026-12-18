import { getEditionForDay, getLatestEdition } from '../data/editions';
import { originFrom } from '../newsletters/core';
import { editionArt } from '../newsletters/art';
import { pictureFor } from '../newsletters/picture';
import { sendNewsletterIssue, type NewsletterSendResult } from '../newsletters/send';
import { EMAIL_FRONT, editionMail } from './email-core';
import type { NewsletterMail } from '../newsletters/types';
import type { SavedEdition } from './types';

// The Daily Edition's email. The scheduled press run calls sendEditionEmail
// after publishing; a manual run or a backfill never does, so a preview built
// before press time is not what people receive.

const withPicture = async (e: SavedEdition, origin: string) =>
  editionMail(e, origin, await pictureFor('daily-edition', editionArt(e.pack.markets?.rows ?? [], e.pack.numbers.itemsRead, Math.min(e.narrative.front.length, EMAIL_FRONT))));

export async function latestEditionMail(origin: string): Promise<NewsletterMail | null> {
  const e = await getLatestEdition(true);
  return e ? withPicture(e, origin) : null;
}

export async function sendEditionEmail(day: string, deadlineAt: number): Promise<NewsletterSendResult | null> {
  const e = await getEditionForDay(day);
  const mail = e?.is_published ? await withPicture(e, originFrom(process.env)) : null;
  return mail ? sendNewsletterIssue('edition', mail, { deadlineAt }) : null;
}
