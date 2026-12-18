import { getPreprintIssue, type PreprintIssue } from '../../data';
import type { NewsletterMail } from '../../newsletters/types';
import { preprintMail } from './mail.ts';

// The issue as an email: the latest published one, or a given day's.
export async function latestPreprintMail(origin: string, day?: string): Promise<NewsletterMail | null> {
  const issue: PreprintIssue | null = await getPreprintIssue(day ?? null);
  return issue?.items.length ? preprintMail(issue, origin) : null;
}
