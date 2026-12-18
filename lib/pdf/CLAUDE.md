# PDF rendering (react-pdf)

`shell.tsx` is the kit: fonts, the palette, `PdfCover` (a blue page: the name, title, the dot-screen H), `SectionHead`, `StatBand`, `Callout`, `Html`, `PdfFooter`. `brand.tsx` draws the outline names (`NameMark`), the mark (`ScreenH`) and the publications' pictures (`EditionArt`, `SavantArt`) from the same shapes as the emails and the web (`lib/newsletters/art.ts`).

## The look (Halftone, 2026-12-18)
- Schibsted Grotesk for every word, sentence case, hierarchy from weight, size and space. No small caps, no letter-spaced labels, no double rules, no rounded corners. Numbers in right-aligned columns are the one use of JetBrains Mono.
- Each publication keeps its colour: Savant red cover with its judgments as slabs on their sources, Daily Edition yellow masthead with the month of prices and the fan of stories (its deck is yellow too, `tone: 'yellow'`), everything else blue. Field Report is white and green with its contour lines.
- Dates a reader sees go through `dateLabel`.

## Rules
- Registered font families are `Schibsted` and `JetBrains`, not the Google names. An unregistered family 500s the whole PDF; a Page without `fontFamily` silently falls back to Helvetica.
- Never put scraped or model-written text in JetBrains: the fontkit ligature crash (note in `shell.tsx`).
- Every PDF route must be listed in `next.config.ts` `outputFileTracingIncludes`, or its fonts 500 in production.
- A `flex: 1` child inside the content-sized page body measures 0 tall (every row paints on one line, the page spills onto a second one). 16:9 slides need fixed heights + `overflow: 'hidden'`.
- A long table in a deck continues on a second slide (`tablePages`), because an overfull slide prints its rows on top of each other.
- Headings carry `minPresenceAhead` so none ends a page alone.
- Look at a change before shipping it: `scripts/render-savant-pdf.mts`, `scripts/render-edition-paper.mts`, then `pdftoppm -png` the pages.

## Tests
`npx -y tsx scripts/test-pdf.mts` renders fixtures and reads them back (font, table continuation, no lost rows).
