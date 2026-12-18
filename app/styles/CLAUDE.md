# The design system's stylesheets (app/styles)

Halftone's look is the **Native** design system (2026-12-06): the site as a first-party Mac app. How to build a screen is `docs/design-system.md`; the live reference is `/kit`. The stylesheets are the contract.

## Cascade
- Imported IN ORDER from `app/globals.css`, which then re-bases Tailwind's `@theme` colours and fonts onto the tokens. The ORDER is the cascade.
- Order: `tokens`, `base`, `components`, `kit`, `shell`, `dialogs`, `records`, `about`, then one sheet per surface (`signal-board`, `concepts`, `supply-chain`, `ask`, `lobby` (frozen), `showcase`, `feedback`, `paper-reader`, `newsletters` (the publications' pictures and names), `preprint`, `agent`, `model-run`, `edition`, `savant`, `savant-control`, `traceroute`, `costs-deck`, `education`, `tooling`, `reports`, `datasets`, `briefcase`, `ops` (frozen), `field-report`, `capabilities`, `accounts`).
- A new sheet registers in `globals.css` at its cascade position, then `next dev` restarts (a long-running dev server serves a CSS bundle without a newly imported sheet; `rm -rf .next/dev` if it persists).
- Tailwind v4 is CSS-first (`@import "tailwindcss"` + `@theme`); there is no `tailwind.config`. Utilities read the tokens, so utility-styled markup follows the appearance.
- Unlayered CSS in these sheets beats Tailwind's layered utilities whatever the specificity: a `display: block` on `a.eng-card` silently cancelled `flex flex-col` on the research thread cards. A default that markup may override with a utility goes inside `@layer components { }`.

## Tokens
- Write every value as a token: colour (`--bg`, `--bg-elevated`, `--bg-sunken`, `--fill-1..3`, `--text-1..3`, `--separator`, `--border`, `--accent*`, evidence and status with `-text`), type (`--font-ui|text|display|mono`, `--text-11..36` with `--lh-*`, weights), space (`--space-1..10`), sizes (`--control-sm|md|lg`, `--sidebar-w`, `--toolbar-h`, `--inspector-w`, `--content-w`), shape (`--radius-xs..xl`, `--shadow-1..4`), motion (`--dur-1..4`, `--ease-out`, `--ease-spring`), materials.
- Appearance: light in `:root`; dark under `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])` and again under `:root[data-theme="dark"]`. The two dark blocks must stay identical (the token test diffs them).
- Legacy names (`--ink`, `--dim`, `--faint-ink`, `--line`, `--surface`, `--frame`, `--radius`, `--font-headline`, `--font-body`, `--maxw`, `--card-pad`, ...) are aliases onto the semantic tokens. New rules use the semantic names; an alias goes only when grep shows no use.

## Accessibility floor (WCAG 2.2 AA)
- **Text never takes a raw hue.** `--heat-*`, `--supports`, `--contradicts`, `--siglens-*`, `--accent` are tuned for marks (dots, bars, rings, stripes); text uses the `-text` variant (`--heat-2-text`, `--supports-text`, `--accent-text`, ...). In TSX use `heatTextVar()`, `significanceTextColor()`, `signalLensTextColor()` / `SIGNAL_LENS_TEXT_COLOR` from `lib/format.ts`; the plain helpers stay for backgrounds. Every text token is at 4.5:1 or better on `--bg`, `--bg-elevated`, `--bg-sunken` and a 12% tint of its own hue, light and dark: `scripts/test-design-tokens.mjs` computes it.
- `--text-3` (`--faint-ink`) is the lightest text tone allowed; `--separator` and `--separator-strong` (`--line`, `--ink-faint`) are lines, never text. PDFs keep their own palette in `lib/pdf/*` (out of the web redesign).
- Font-size floor 11px. Colour never carries meaning alone (a number, a word or a glyph beside it). Visible `:focus-visible` ring everywhere (`--focus`). Reduce Motion, Reduce Transparency and Increase Contrast each have an answer in the sheets.
- Skip link: `app/layout.tsx` renders `.skip-link` → `#main`, a zero-size focus target before `{children}`. Not a wrapper: the chat home styles itself as a direct child of `<body>` (`body:has(> .ask-page)`).

## iPhone and the installed web app (audit 2026-12-06, `scripts/audit-iphone.mjs`)
- On `(pointer: coarse)`: `--control-sm|md|lg` grow to 32/36/44 (tokens.css), every text field, textarea and select is 16px (base.css; iOS zooms the page when a smaller field takes focus), kit checkboxes are 20px. Size controls from the tokens and a phone gets a tappable size for free.
- The installed app (`html[data-standalone]`, set in `app/layout.tsx`) has no browser chrome: same-origin PDF, download and `/api/` links open in a new sheet (the layout's click handler), `components/StandaloneResume.tsx` refreshes server data after 10+ minutes in the background, `--safe-bottom` reserves the home-bar strip.
- Dates in TSX go through `lib/format.ts` (`dateLabel`, fixed `HOUSE_TZ`): a local-zone label renders a different day on the UTC server than on a phone (React #418).

## The look, in rules (docs/design-system.md has the why)
- No uppercase, no letter-spaced labels, no `--font-headline`, no dot grids, no square framed plates, no hairline under every row, no looping animation except a loading indicator (a spinner, or the chat's shimmering status line, `.ask-act__label`), no emoji as icons. `node scripts/test-design-lint.mjs` checks the mechanical ones; a restyled sheet joins its `MIGRATED` set and must stay clean.
- Monospace (`--font-mono`) only for code, record codes and identifiers.
- Glass (backdrop blur) only on the shell's functional layer and popovers, never on content or on anything that scrolls.
- Kit names to know before inventing one: `.btn--*`, `.field`, `.input`, `.chip`, `.badge--*`, `.kbd`, `.cite`, `.menu`, `.popover`, `.segmented`, `.switch`, `.stat`, `.tally`, `.dir`, `.meter`, `.spark`, `.chart`, `.table`, `.list`/`.row`, `.record`, `.callout`, `.answer-block`, `.agent-run`, `.document`, `.empty`, `.disclosure` (on a `<summary>`). Tailwind owns `.block` (hence `.answer-block`) and `.basis.doc` exists (hence `.document`).
