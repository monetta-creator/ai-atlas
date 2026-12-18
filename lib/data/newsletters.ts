import { one, q } from '../db';
import { SQL_DUE_RECIPIENTS } from '../newsletters/sql';
import type { RecipientStatus } from '../newsletters/core';
import type { NewsletterKey } from '../newsletters/types';

// Newsletter reads (migration 0090). Admin surfaces and the senders only:
// these rows are people's email addresses. The unsubscribe token leaves this
// module only for the sender.

export interface NewsletterSendRow {
  id: string;
  newsletter: NewsletterKey;
  issue_key: string;
  email: string;
  is_test: boolean;
  status: 'sending' | 'sent' | 'failed';
  error: string | null;
  at: string;
}

export interface NewsletterPerson {
  id: string;
  email: string;
  name: string | null;
  status: RecipientStatus;
  unsubscribed_at: string | null;
  newsletters: NewsletterKey[];
  last: Omit<NewsletterSendRow, 'id' | 'email'> | null;
}

export async function listNewsletterPeople(): Promise<NewsletterPerson[]> {
  return q<NewsletterPerson>(
    `select r.id::text as id, r.email, r.name, r.status, r.unsubscribed_at::text as unsubscribed_at,
            coalesce((select array_agg(s.newsletter order by s.newsletter) from newsletter_subscriptions s where s.recipient_id = r.id), '{}') as newsletters,
            (select jsonb_build_object('newsletter', d.newsletter, 'issue_key', d.issue_key, 'is_test', d.is_test,
                                       'status', d.status, 'error', d.error, 'at', d.updated_at)
               from newsletter_sends d where d.recipient_id = r.id order by d.created_at desc limit 1) as last
       from newsletter_recipients r
      order by (r.status = 'unsubscribed'), lower(coalesce(r.name, r.email))`
  );
}

export async function listNewsletterSends(limit = 40): Promise<NewsletterSendRow[]> {
  return q<NewsletterSendRow>(
    `select id::text as id, newsletter, issue_key, email, is_test, status, error, updated_at::text as at
       from newsletter_sends order by created_at desc limit $1`,
    [Math.max(1, Math.min(200, limit))]
  );
}

export async function dueNewsletterRecipients(key: NewsletterKey): Promise<{ id: string; email: string; token: string }[]> {
  return q(SQL_DUE_RECIPIENTS, [key]);
}

export async function getNewsletterRecipient(id: string): Promise<{ id: string; email: string; token: string; status: RecipientStatus } | null> {
  return one(
    `select id::text as id, email, unsubscribe_token as token, status from newsletter_recipients where id = $1::uuid`, [id]
  );
}

// Every address the newsletters panel governs, whatever its state: Savant's
// older recipient list skips them, so the panel's switch is the only answer.
export async function newsletterAddresses(): Promise<Set<string>> {
  return new Set((await q<{ e: string }>(`select lower(email) as e from newsletter_recipients`)).map((r) => r.e));
}
