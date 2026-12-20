# Newsletters (migration `0090`)

Who gets Halftone email and how an issue is sent. Three newsletters, keys in `types.ts`: `preprint`, `edition`, `savant` (the same three are a CHECK in the migration).

## Files
- `types.ts` (keys, `NewsletterMail`, `UNSUBSCRIBE_SLOT`), `core.ts` (addresses, From line, setup state, retry rules), `layout.ts` (the shared email look), `art.ts` + `letters.ts` (the pictures, as SVG), `sql.ts` (who is due, the claim): all plain-Node loadable.
- `picture.ts`: SVG to PNG through `next/og`, the one part that needs Next. Returns null on any failure and the issue goes out with a plain coloured band.
- `send.ts`: `sendNewsletterIssue(key, mail, { deadlineAt })` for an issue, `sendNewsletterTest` for one person. `registry.ts`: `latestMail(key)` for Send Test.
- `compare-core.ts` (pure) + `compare.ts`: the two percentages a story compares, as bars. One small model call per issue names the sides; code keeps a pair only when both numbers are percentages in the text and are not a range.
- Renderers live with their newsletter: `lib/research/preprint/mail.ts` + `email.ts`, `lib/edition/email-core.ts` + `email.ts`, `lib/savant/mail.ts` (an issue with a story) + `email.ts` (older issues and the older list).
- `/newsletters` (public, the sidebar's Newsletters row; it replaced News Blotter on 2026-12-18) is a shelf of three covers (`components/newsletters/Covers.tsx`), each drawn from the latest published issue and linking to its home: `/blotter`, `/research`, `/savant`. Savant's cover shows only its title and the shape of its judgments, because the issue needs an access key.
- On the web: `components/newsletters/Pictures.tsx` (the same shapes inline, with one opening move), `CompareBars.tsx`, styles `.nl-*` in `app/styles/newsletters.css`.
- Reads `lib/data/newsletters.ts`, writes `lib/mutations/newsletters.ts`, actions `lib/actions/newsletters.ts`, panel `/newsletters/people` (admin, `components/newsletters/NewslettersPanel.tsx`).

## Rules
- **Claim before send.** `SQL_CLAIM_SEND` inserts the `newsletter_sends` row (partial unique index on newsletter, issue, person) before the provider is called, so overlapping cron windows cannot mail anyone twice. It re-checks active + subscribed in the same statement. Failed rows retry up to 3 attempts; a row stuck in `sending` can be taken over after 15 minutes. The row id is the provider's idempotency key, so a retry after a timeout cannot deliver twice. Calling the sender again for the same issue is always safe, and is how sweeps retry.
- **Who calls it**: the publishing path, never a backfill. The edition cron mails only its scheduled run (no `?day=`); Savant mails on save when the issue is current (`isCurrentIssue`) and its sweeps pick up anyone missed.
- **Never put a person's link in shared HTML.** A renderer writes `UNSUBSCRIBE_SLOT` once in the HTML and once in the text; the sender fills it per person.
- **Only a POST unsubscribes.** Mail scanners open every link. GET on the API route redirects to `/unsubscribe/[token]`, which never touches the database; its button and a mail client's one-click both POST. A made-up token gets the same answer as a real one.
- **An unsubscribe sticks.** Adding the address again reports it and changes nothing; Resubscribe is a separate, confirmed move. Remove deletes the person and their delivery log.
- **Full content in the email.** Halftone may be blocked on a work network: link out to the source (arXiv, the outlet), not only to a Halftone page.
- **Tables and inline styles** (Outlook on Windows). No rounded corners: Outlook squares them anyway. One `<style>` block holds phone sizes and nothing may depend on it. No flex, grid, CSS variables, or images fetched from a server.
- **The picture is the day's own data and travels inside the message** (`cid:`, `NewsletterMail.images`): a linked image would be blocked with the site on a work network, and hidden by mail programs until clicked. Preprint (blue) is a halftone: one dot per paper scored that week, each topic gathered at its own fixed place, size = score, the picks in yellow. Daily Edition (yellow): a month of the market basket pulled into one knot at today, the day's stories fanning out, the front ones long. Savant (red): each judgment a slab on its sources, higher = likelier, thicker = surer, wider legs = better grades. The caption under the picture explains it and appears only with it. Never swap in stock or generated art.
- `MailIssue.standing` (a few lines before the items) and `MailIssue.chart` (rows of a name, a strip picture and a count) are how Preprint carries the Frontier map: the lane names are real text in table cells and each strip is its own small PNG (`laneStrip` in `art.ts`), so a name stays beside its strip in every mail program and at every width. Both are optional; a failure building them sends the brief alone.
- The product's name in email comes from `BRAND_NAME` (`lib/brand.ts`).
- **Reload `/newsletters/people` after a deploy before pressing Send Test.** The host pins an open tab to the version it was loaded from, so an old tab sends the old email (2026-12-18: three tests went out in the old look nine minutes after the new one was live). Scheduled sends are not affected.
- Look at a change before shipping it: `npx -y tsx scripts/render-newsletter.mts [dir]` writes both latest emails to HTML files and sends nothing.
- Savant's older list (`savant_prefs.email_enabled`, `portal_keys.savant_email`) skips every address on `/newsletters/people`, so the panel's switch is the only answer for anyone on it.
- The repo is public: no real address or sending domain in code, tests or docs. Tests use `example.invalid`.

- The plain emails (access key, access request, the Agent's brief, older Savant issues) share `lib/email/system.ts`: the same type on white under a coloured band, no picture.

## Env
`RESEND_API_KEY` (unset = nothing is sent or claimed), `NEWSLETTER_FROM` (then `AGENT_EMAIL_FROM`, then Resend's onboarding address, which reaches only the account owner), `NEWSLETTER_REPLY_TO`, `APP_BASE_URL`.

## Tests
`node scripts/test-newsletters.mjs` (pure), `node scripts/test-newsletters-db.mjs` (the SQL, rolled back), `npx -y tsx scripts/test-newsletters-send.mts` (the real send path with a fake email service inside a rolled-back transaction).
