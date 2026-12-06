# Console design system (app/styles)

The visual language lives in `app/styles/*.css`; the stylesheets are the contract.

## Cascade
- Imported IN ORDER from `app/globals.css`, which then re-bases the `@theme` color tokens onto the design vars and re-asserts the plotting-grid body background.
- Order: `tokens`, `base`, `components` (shared controls), then one sheet per surface (`signal-board`, `sitenav`, `concepts`, `supply-chain`, `ask`, `lobby`, `rail`, `showcase`, `feedback`, `paper-reader`), then `home` (the `.bs` broadsheet layer), `traceroute` (scoped to `.tr`), `costs-deck` (`.cdk-*` 16:9 deck stage), `education` (scoped to `.edu`), `tooling` (`.tl-*`), `reports` (`.rp-*`).
- The import ORDER is the cascade. Register a new surface sheet in `globals.css` at its cascade position.
- Tailwind v4 is CSS-first (`@import "tailwindcss"` + `@theme`); there is no `tailwind.config`.

## Accessibility floor (WCAG AA, 2026-12-06 audit)
- **Text never takes a raw hue.** `--heat-*`, `--supports`, `--contradicts`, `--siglens-*` are tuned for dots, stripes, fills and borders; as text they fail (heat-2 is 2.3:1). A `color:` uses the `-text` variant (`--heat-2-text`, `--supports-text`, ...; tokens.css, re-pointed for dark). In TSX use `heatTextVar()`, `significanceTextColor()`, `signalLensTextColor()` / `SIGNAL_LENS_TEXT_COLOR` from `lib/format.ts`; the plain helpers stay for backgrounds.
- `--faint-ink` is the lightest text tone allowed (4.57:1 on `--bg`); `--ink-faint` is a hairline color, never text. PDFs mirror it as `FAINT = '#677282'` in `lib/pdf/*`.
- Font-size floor is 11px (decorative glyphs exempt).
- Skip link: `app/layout.tsx` renders `.skip-link` → `#main`, a zero-size focus target before `{children}`. Not a wrapper: the chat home and others style themselves as direct children of `<body>` (`body:has(> .ask-page)`).
