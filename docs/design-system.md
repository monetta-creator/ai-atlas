# The design system (Native, since 2026-12-06)

The AI Atlas looks and behaves like a first-party Mac app: a source-list sidebar, a glass toolbar, a calm content column, an inspector that opens beside the content when you click a citation or a row. Quiet by default, one accent colour for action and selection, colour in the data only where it carries meaning, the system face, everything reachable from the keyboard.

This file is how to build a screen. The live reference is **`/kit`** (every token and every primitive in every state, drawn by the real components, contrast computed in the browser). The rules for the stylesheets are in `app/styles/CLAUDE.md`.

## The layers

| Layer | Where | What it holds |
|---|---|---|
| Tokens | `app/styles/tokens.css` | Semantic colour (light, dark, auto), type scale, 4px spacing, control sizes, radii, shadows, motion, materials, domain hues with text-safe variants, and the legacy aliases that old sheets still read |
| Base | `app/styles/base.css` | Reset, document type, links, focus ring, skip link, `.wrap`, the page header (`PageTop`) |
| Controls | `app/styles/components.css` | The long-standing class names (`.btn` and its variants, `.input`, `.field`, `.badge`, `.toggle`, `.ls-card`, `.plate`, inline edit mode) restyled to the kit |
| Kit | `app/styles/kit.css` | The shared vocabulary: utilities, primitives, data, generated blocks, the document layout, the `/kit` page |
| Shell | `app/styles/shell.css` | The window: sidebar, toolbar, inspector, palette, overlay sidebar under 960px, print, standalone |
| Dialogs | `app/styles/dialogs.css`, `feedback.css` | The shared modal, view-data table, related table, admin-only notice, the dialog card |
| Surfaces | one sheet each | Records, the chat (`ask.css`), signals, the editions, reports, data, about, education, decks |
| React | `components/ui/*` | The primitives that emit the kit classes; import from `@/components/ui` |
| Shell React | `components/shell/*` | `Sidebar`, `Toolbar`, `Palette`, `ToolbarPortal`, `shell-state` (sidebar, palette, open chat, appearance), `nav-meta` (icons and short labels for `lib/nav.ts`) |

## Building a new screen

1. Create the route as usual (`app/<route>/page.tsx`, `export const dynamic = 'force-dynamic'` if it reads cookies or the DB). Gate it the usual way (`adminGate` first for admin pages). Never render `<Header>`: the chrome renders once in `app/layout.tsx`.
2. Top of the page: `<section className="wrap">` then `<PageTop pathname label viewer ... />`. The toolbar already names the section; `PageTop` adds the pathway (below a hub only), the info button, the large title, the page's one primary action and the section's tabs.
3. The body is composed from the kit. A record page uses the `.document` layout: a title, a `Callout` for its test, `Stat`s and a `Tally`, `DocSection`s with plain semibold headings, lists as `Row`s or a `.table`. A console uses `.answer-block` wells, `Stat`s, tables and `Button`s. A list or catalogue uses `Row`s or a quiet grid of `.plate` cards on `--bg-sunken`.
4. Put the screen's own toolbar items (a picker, a page action) in the window toolbar with `<ToolbarPortal>`. Put a record's detail in an `<Inspector>`.
5. If the screen needs styles, add a sheet only when the existing ones cannot carry it: name its classes with a short prefix, write every value as a token, register it in `app/globals.css` at its cascade position (and restart `next dev`: a long-running dev server can serve a CSS bundle without a newly imported sheet), and add it to the `MIGRATED` set in `scripts/test-design-lint.mjs` so it stays clean.

```tsx
import PageTop from '@/components/PageTop';
import { AnswerBlock, Badge, Button, DocSection, Row, List, Stat, Tally } from '@/components/ui';

export default async function Page() {
  // ...data, viewer
  return (
    <section className="wrap">
      <PageTop pathname="/example" label="Example" viewer={viewer} action={<Button variant="primary">Run Now</Button>} />
      <div className="stats"><Stat figure={219} label="Evidence" /><Stat figure={78} label="Supporting" keyTone="supports" /></div>
      <Tally supports={78} contradicts={36} neutral={105} />
      <DocSection title="Latest" count="12 of 219">
        <List label="Latest evidence">
          {rows.map((r) => <Row key={r.id} href={r.href} icon="signal" title={r.title} meta={r.outlet} end={<Badge>{r.dir}</Badge>} />)}
        </List>
      </DocSection>
    </section>
  );
}
```

## The primitives (`@/components/ui`)

- **Controls**: `Button` (`primary` is the one accent action of a view; `secondary` default; `plain` accent text; `quiet` neutral text; `danger`; sizes `sm` `md` `lg`; `icon`, `iconEnd`, `loading`), `ButtonLink`, `IconButton` (label required: it is the accessible name and the tooltip), `Field` with `Input` / `Textarea` / `Select`, `SearchField`, `Checkbox`, `Chip` (toggle or link), `Badge` (tones), `Kbd`, `Avatar`, `Spinner` (only while something loads), `Progress`, `Divider`, `Empty` (an empty state invites the next action).
- **Interactive** (client): `Segmented`, `Switch`, `MenuButton` (keyboard: arrows, Home, End, Enter, Esc returns focus), `Popover`, `Inspector`, `Shortcut`.
- **Data**: `Stat`, `Tally` (supports, contradicts, neutral, with the counts beside the bar), `InlineTally` (after a claim citation), `Dir` (a glyph and a word), `Meter` (the confidence word with a four-step echo), `Spark`, `List` and `Row`, `Record`, `Callout`, `AnswerBlock`, `DocSection`.
- **Disclosure**: a `<details>` whose `<summary className="disclosure">` draws the one chevron marker on the site (no ▸, ›, or the browser triangle). Sheet-owned disclosures (`.tl-details`, `.ds-list`, `.rp-console`, `.acct-*`, `.rec-more`) draw the same chevron.
- **Icons**: `Icon` from `components/ui/icons.tsx`, one family (16px grid, 1.5px stroke). Add a glyph there; never inline an svg in a page.

## Rules that keep it Native

- **Type**: the system face (SF Pro on a Mac). Interface text 13px, reading text 15/24, the floor 11px. Titles are bold display, sections semibold, never uppercase, never letter-spaced. Monospace only for code, record codes (`3.3`, `B1`, `S2`) and identifiers; figures use tabular numerals in the UI face.
- **Colour**: grounds, fills, separators and text tokens for everything; the accent (Mac blue) for action and selection only; evidence green, red and grey only in data, always beside a number, a word or a glyph. Text that takes a hue uses its `-text` token.
- **Shape**: controls 6px, cards and wells 12px, no borders on content cards (a tinted ground instead), hairline separators only between groups, never under every row.
- **Glass** only on the functional layer (sidebar, toolbar, inspector, menus, palette), never on content; Reduce Transparency and Increase Contrast swap to opaque.
- **Motion**: 120 to 480ms, ease-out or the spring; nothing loops except a loading indicator (a spinner, or the chat's shimmering status line); Reduce Motion stops everything but the spinner, which keeps turning because it is the only sign that work is under way.
- **Copy**: title-style capitalization on buttons, menu items and window titles (Save Changes, Ask About This); sentence case elsewhere; labels say what happens; no em dashes; dry, specific microcopy built from real data.
- **Keyboard**: ⌘K palette, ⌘\ sidebar, ⇧⌘O new chat (⌘N belongs to the browser), `/` and `@` in the composer, Esc closes, arrows move in menus and lists.

## Tests

- `node scripts/test-design-tokens.mjs`: every token defined in light and dark, the two dark blocks identical, every text token and `-text` hue at 4.5:1 or better on every ground (computed), control edges at 3:1.
- `node scripts/test-design-lint.mjs [sheet]`: no uppercase, no caps tracking, no sub-11px type, no `--font-headline`, no dot grids; colour literals and mono uses reported. Sheets on the `MIGRATED` list fail the run if they regress.
- `npx -y tsx scripts/test-ui-kit.mts`: every primitive server-rendered, its classes, roles and ARIA checked.

## Appearance

Light and dark follow the Mac (Auto). The account menu at the foot of the sidebar offers Match the Mac, Light and Dark, stored as `{theme}` under `localStorage['atlas-console']` and applied before first paint by the init script in `app/layout.tsx` (`[data-theme="light" | "dark"]`). The palette has the same three actions.

## History

The Console Broadsheet look (Anton headlines, square framed plates, dot grid, caps kickers, mono labels) retired on 2026-12-06. The old token names survive as aliases in `tokens.css` until no sheet reads them. The design exploration (three directions, the chosen one, the contract) lives in `private/design/` (untracked).
