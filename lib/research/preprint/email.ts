import { getIssueDots, getPreprintIssue } from '../../data';
import { preprintArt } from '../../newsletters/art';
import { pictureFor } from '../../newsletters/picture';
import type { NewsletterMail } from '../../newsletters/types';
import { preprintMail } from './mail.ts';

// The issue as an email: the latest published one, or a given day's. The
// picture is the week's papers as dots; without it the email still goes out.
export async function latestPreprintMail(origin: string, day?: string): Promise<NewsletterMail | null> {
  const issue = await getPreprintIssue(day ?? null);
  if (!issue?.items.length) return null;
  const dots = await getIssueDots(issue.day).catch(() => []);
  const image = await pictureFor('preprint', preprintArt(dots));
  return preprintMail(issue, origin, image && { image, papers: dots.length });
}
