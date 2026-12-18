# Newsletters (migration `0090`)

Who gets Atlas email and how an issue is sent. Three newsletters, keys in `types.ts`: `preprint`, `edition`, `savant` (the same three are a CHECK in the migration).

## Files
- `types.ts` (keys, `NewsletterMail`, `UNSUBSCRIBE_SLOT`), `core.ts` (addresses, From line, setup state, retry rules), `layout.ts` (the shared email look), `sql.ts` (who is due, the claim): all plain-Node loadable.
- `send.ts`: `sendNewsletterIssue(key, mail, { deadlineAt })` for an issue, `sendNewsletterTest` for one person. `registry.ts`: `latestMail(key)` for Send Test.
- Renderers live with their newsletter: `lib/research/preprint/email.ts`, `lib/edition/email-core.ts` + `email.ts`, `lib/savant/email.ts` (keeps its own look).
- Reads `lib/data/newsletters.ts`, writes `lib/mutations/newsletters.ts`, actions `lib/actions/newsletters.ts`, panel `/newsletters` (admin, `components/newsletters/`).

## Rules
- **Claim before send.** `SQL_CLAIM_SEND` inserts the `newsletter_sends` row (partial unique index on newsletter, issue, person) before the provider is called, so overlapping cron windows cannot mail anyone twice. It re-checks active + subscribed in the same statement. Failed rows retry up to 3 attempts; a row stuck in `sending` can be taken over after 15 minutes. The row id is the provider's idempotency key, so a retry after a timeout cannot deliver twice. Calling the sender again for the same issue is always safe, and is how sweeps retry.
- **Who calls it**: the publishing path, never a backfill. The edition cron mails only its scheduled run (no `?day=`); Savant mails on save when the issue is current (`isCurrentIssue`) and its sweeps pick up anyone missed.
- **Never put a person's link in shared HTML.** A renderer writes `UNSUBSCRIBE_SLOT` once in the HTML and once in the text; the sender fills it per person.
- **Only a POST unsubscribes.** Mail scanners open every link. GET on the API route redirects to `/unsubscribe/[token]`, which never touches the database; its button and a mail client's one-click both POST. A made-up token gets the same answer as a real one.
- **An unsubscribe sticks.** Adding the address again reports it and changes nothing; Resubscribe is a separate, confirmed move. Remove deletes the person and their delivery log.
- **Full content in the email.** The Atlas may be blocked on a work network: link out to the source (arXiv, the outlet), not only to an Atlas page.
- **Tables and inline styles only** (Outlook on Windows). No `<style>`, flex, grid, CSS variables or remote images.
- Savant's older list (`savant_prefs.email_enabled`, `portal_keys.savant_email`) skips every address on `/newsletters`, so the panel's switch is the only answer for anyone on it.
- The repo is public: no real address or sending domain in code, tests or docs. Tests use `example.invalid`.

## Env
`RESEND_API_KEY` (unset = nothing is sent or claimed), `NEWSLETTER_FROM` (then `AGENT_EMAIL_FROM`, then Resend's onboarding address, which reaches only the account owner), `NEWSLETTER_REPLY_TO`, `APP_BASE_URL`.

## Tests
`node scripts/test-newsletters.mjs` (pure), `node scripts/test-newsletters-db.mjs` (the SQL, rolled back), `npx -y tsx scripts/test-newsletters-send.mts` (the real send path with a fake email service inside a rolled-back transaction).
