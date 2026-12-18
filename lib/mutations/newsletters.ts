import { randomBytes } from 'node:crypto';
import { exec, one, withTx } from '../db';
import { SQL_CLAIM_SEND, SQL_FINISH_SEND, SQL_UNSUBSCRIBE } from '../newsletters/sql';
import { MAX_ATTEMPTS, type RecipientStatus } from '../newsletters/core';
import type { NewsletterKey } from '../newsletters/types';

// Newsletter people and deliveries (migration 0090). Only the admin actions
// (lib/actions/newsletters.ts), the senders (lib/newsletters/send.ts) and the
// unsubscribe route call these.

export type AddRecipientResult =
  | { added: true; id: string }
  | { added: false; status: RecipientStatus; unsubscribedAt: string | null };

// An address already on the list is never changed here: the caller says so,
// and an unsubscribed person stays unsubscribed.
export async function addNewsletterRecipient(email: string, name: string | null, keys: NewsletterKey[]): Promise<AddRecipientResult> {
  return withTx(async (c) => {
    const ins = await c.query(
      `insert into newsletter_recipients (email, name, unsubscribe_token) values ($1, $2, $3)
       on conflict ((lower(email))) do nothing returning id::text as id`,
      [email, name, randomBytes(32).toString('base64url')]
    );
    const id = (ins.rows[0] as { id: string } | undefined)?.id;
    if (!id) {
      const cur = await c.query(
        `select status, unsubscribed_at::text as at from newsletter_recipients where lower(email) = lower($1)`, [email]
      );
      const row = cur.rows[0] as { status: RecipientStatus; at: string | null } | undefined;
      return { added: false, status: row?.status ?? 'active', unsubscribedAt: row?.at ?? null };
    }
    if (keys.length) {
      await c.query(
        `insert into newsletter_subscriptions (recipient_id, newsletter) select $1::uuid, unnest($2::text[]) on conflict do nothing`, [id, keys]
      );
    }
    return { added: true, id };
  });
}

export async function setNewsletterSubscription(recipientId: string, key: NewsletterKey, on: boolean): Promise<void> {
  if (on) {
    await exec(
      `insert into newsletter_subscriptions (recipient_id, newsletter)
       select id, $2 from newsletter_recipients where id = $1::uuid on conflict do nothing`, [recipientId, key]
    );
  } else {
    await exec(`delete from newsletter_subscriptions where recipient_id = $1::uuid and newsletter = $2`, [recipientId, key]);
  }
}

// from guards the move: pausing never overwrites an unsubscribe that landed a
// moment earlier. Returns false when the row was not in that state.
export async function setNewsletterRecipientStatus(id: string, from: RecipientStatus, to: 'active' | 'paused'): Promise<boolean> {
  const n = await exec(
    `update newsletter_recipients set status = $3, unsubscribed_at = null where id = $1::uuid and status = $2`, [id, from, to]
  );
  return n > 0;
}

// Forgets the person: their row, their subscriptions and their deliveries.
export async function removeNewsletterRecipient(id: string): Promise<void> {
  await withTx(async (c) => {
    await c.query(`delete from newsletter_sends where recipient_id = $1::uuid`, [id]);
    await c.query(`delete from newsletter_recipients where id = $1::uuid`, [id]);
  });
}

export async function unsubscribeByToken(token: string): Promise<void> {
  await exec(SQL_UNSUBSCRIBE, [token]);
}

// ---- Deliveries ----

export async function claimNewsletterSend(key: NewsletterKey, issueKey: string, recipientId: string): Promise<string | null> {
  return (await one<{ id: string }>(SQL_CLAIM_SEND, [key, issueKey, recipientId, MAX_ATTEMPTS]))?.id ?? null;
}

export async function recordTestSend(key: NewsletterKey, issueKey: string, recipientId: string, email: string): Promise<string> {
  const row = await one<{ id: string }>(
    `insert into newsletter_sends (newsletter, issue_key, recipient_id, email, is_test) values ($1, $2, $3::uuid, $4, true) returning id::text as id`,
    [key, issueKey, recipientId, email]
  );
  if (!row) throw new Error('could not record the test send');
  return row.id;
}

export async function finishNewsletterSend(id: string, r: { ok: boolean; providerId?: string | null; error?: string | null }): Promise<void> {
  await exec(SQL_FINISH_SEND, [id, r.ok ? 'sent' : 'failed', r.providerId ?? null, r.ok ? null : (r.error ?? 'send failed').slice(0, 400)]);
}
