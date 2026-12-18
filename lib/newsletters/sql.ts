// PLAIN-NODE LOADABLE: the statements that decide who is mailed and that no
// one is mailed twice, kept as text so scripts/test-newsletters-db.mjs runs
// the exact SQL the app runs.

// $1 newsletter. Active people subscribed to it, oldest first.
export const SQL_DUE_RECIPIENTS = `
  select r.id::text as id, r.email, r.unsubscribe_token as token
    from newsletter_recipients r
    join newsletter_subscriptions s on s.recipient_id = r.id and s.newsletter = $1
   where r.status = 'active'
   order by r.created_at, r.id`;

// $1 newsletter, $2 issue key, $3 recipient id, $4 max attempts. One statement
// claims the send: it re-checks that the person is still active and still
// subscribed, inserts the row, or takes over a failed one (attempts left) or
// one stuck in 'sending' for 15 minutes. No row back = not ours to send.
export const SQL_CLAIM_SEND = `
  insert into newsletter_sends (newsletter, issue_key, recipient_id, email)
  select $1, $2, r.id, r.email
    from newsletter_recipients r
    join newsletter_subscriptions s on s.recipient_id = r.id and s.newsletter = $1
   where r.id = $3::uuid and r.status = 'active'
  on conflict (newsletter, issue_key, recipient_id) where not is_test
  do update set status = 'sending', attempts = newsletter_sends.attempts + 1, error = null, email = excluded.email
   where newsletter_sends.attempts < $4
     and (newsletter_sends.status = 'failed'
          or (newsletter_sends.status = 'sending' and newsletter_sends.updated_at < now() - interval '15 minutes'))
  returning id::text as id`;

// $1 send id, $2 'sent' | 'failed', $3 provider id, $4 error.
export const SQL_FINISH_SEND = `
  update newsletter_sends set status = $2, provider_id = $3, error = $4 where id = $1::uuid`;

// $1 token. Idempotent: a second click changes nothing.
export const SQL_UNSUBSCRIBE = `
  update newsletter_recipients
     set status = 'unsubscribed', unsubscribed_at = now()
   where unsubscribe_token = $1 and status <> 'unsubscribed'`;
