import { originFrom } from './core';
import type { NewsletterKey, NewsletterMail } from './types';

// The latest published issue of each newsletter, rendered for email (the
// panel's Send Test). Imported on demand so one newsletter's reader never
// loads the others. Null = nothing published yet.
export async function latestMail(key: NewsletterKey, origin: string = originFrom(process.env)): Promise<NewsletterMail | null> {
  switch (key) {
    case 'preprint': return (await import('../research/preprint/email')).latestPreprintMail(origin);
    case 'edition': return (await import('../edition/email')).latestEditionMail(origin);
    case 'savant': return (await import('../savant/email')).latestSavantMail(origin);
  }
}
