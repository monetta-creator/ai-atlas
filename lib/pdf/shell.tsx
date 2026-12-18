import path from 'node:path';
import { Document, Page, View, Text, Link, Font, StyleSheet } from '@react-pdf/renderer';
import { parse, HTMLElement, NodeType, type Node } from 'node-html-parser';
import type { ReactNode } from 'react';
import { BLUE, INK } from '../newsletters/art';
import { NameMark, ScreenH } from './brand';
import { dateLabel } from '../format';

// Halftone's PDF kit (2026-12-18): Schibsted Grotesk for every word, the
// brand's blue, near-black and two grays, sentence case, weight and space
// instead of rules and small caps. The names and the mark are outlines
// (./brand.tsx). Fonts (OFL, lib/pdf/fonts) are traced into the PDF routes by
// next.config.ts outputFileTracingIncludes. Server-only: react-pdf renders in
// the PDF Route Handlers, never in the Server-Component graph. The HTML
// converter handles the citation-gated subset (p/h2/h3/strong/em/u/code/br/
// ul/ol/li/blockquote/a); links become clickable /URI annotations, internal
// hrefs absolutized against the request origin.

export { BLUE, INK };
export const DIM = '#424245';
export const FAINT = '#6e6e73'; // 5.1:1 on white, the lightest text allowed
export const LINE = '#d2d2d7';
export const WASH = '#f5f5f7';
export const TINT = '#eaf1fd';

const FONT_DIR = path.join(process.cwd(), 'lib', 'pdf', 'fonts');
let registered = false;
export function registerFonts(): void {
  if (registered) return;
  registered = true;
  Font.register({
    family: 'Schibsted',
    fonts: [
      { src: path.join(FONT_DIR, 'SchibstedGrotesk-Regular.ttf'), fontWeight: 'normal' },
      { src: path.join(FONT_DIR, 'SchibstedGrotesk-Bold.ttf'), fontWeight: 'bold' },
      // No italic binaries are embedded; map the italic style onto the upright faces
      // so narrative <em>/<i> renders upright instead of throwing "Could not resolve
      // font" and 500ing the whole document.
      { src: path.join(FONT_DIR, 'SchibstedGrotesk-Regular.ttf'), fontWeight: 'normal', fontStyle: 'italic' },
      { src: path.join(FONT_DIR, 'SchibstedGrotesk-Bold.ttf'), fontWeight: 'bold', fontStyle: 'italic' },
    ],
  });
  // Figures in right-aligned columns only (the decks' tables): Schibsted's
  // digits have different widths and react-pdf cannot switch on its tabular
  // set. Never put scraped or model-written text in it: the face's contextual
  // alternates ("...", "//", "==", "->") substitute glyphs that fontkit
  // 2.0.4's ESM build (the one Next bundles) cannot read (RangeError: Offset
  // is outside the bounds of the DataView). Verified 2026-09-18.
  Font.register({ family: 'JetBrains', src: path.join(FONT_DIR, 'JetBrainsMono-Regular.ttf') });
  // No hyphenation, ragged right.
  Font.registerHyphenationCallback((word) => [word]);
}

export const s = StyleSheet.create({
  page: {
    paddingTop: 50, paddingHorizontal: 52, paddingBottom: 62,
    fontFamily: 'Schibsted', fontSize: 10, color: INK, lineHeight: 1.55,
  },
  cover: { padding: 52, fontFamily: 'Schibsted', color: '#ffffff', backgroundColor: BLUE },
  coverKind: { fontSize: 12, fontWeight: 'bold', marginTop: 66, marginBottom: 10 },
  coverTitle: { fontSize: 33, fontWeight: 'bold', lineHeight: 1.12, letterSpacing: -0.7, marginBottom: 16, maxWidth: 470 },
  coverSubject: { fontSize: 13, lineHeight: 1.5, maxWidth: 420 },
  coverMeta: { fontSize: 9.5, lineHeight: 1.6 },
  coverFoot: { position: 'absolute', bottom: 52, left: 52, right: 52, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  coverNote: { width: 210 },
  footer: { position: 'absolute', bottom: 28, left: 52, right: 52, fontSize: 7.5, color: FAINT },
  sectionHead: { fontSize: 14, fontWeight: 'bold', letterSpacing: -0.2, lineHeight: 1.25, color: INK, marginTop: 20, marginBottom: 7 },
  statBand: { flexDirection: 'row', backgroundColor: WASH, paddingVertical: 11, marginBottom: 14 },
  statCell: { flex: 1, paddingLeft: 13, paddingRight: 4 },
  statN: { fontSize: 19, fontWeight: 'bold', letterSpacing: -0.4, lineHeight: 1.1 },
  statL: { fontSize: 7.5, color: FAINT, marginTop: 3, lineHeight: 1.3 },
  note: { fontSize: 8.5, color: DIM, lineHeight: 1.6, marginBottom: 6 },
  panel: { backgroundColor: WASH, padding: 14, marginBottom: 14 },
  panelKicker: { fontSize: 8.5, fontWeight: 'bold', color: BLUE, marginBottom: 3 },
  panelBody: { fontSize: 11.5, fontWeight: 'bold', lineHeight: 1.45 },
  panelSub: { fontSize: 9.5, color: DIM, lineHeight: 1.5 },
  callout: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6, marginTop: 14, marginBottom: 6 },
  para: { marginBottom: 6 },
  bold: { fontWeight: 'bold' },
  italic: { fontStyle: 'italic' },
  underline: { textDecoration: 'underline' },
  link: { color: BLUE, textDecoration: 'underline' },
  li: { flexDirection: 'row', marginBottom: 3 },
  bullet: { width: 14 },
  liText: { flex: 1 },
  bq: { paddingLeft: 14, marginBottom: 6, color: DIM },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: LINE, paddingVertical: 4.5 },
  rowHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: INK, paddingBottom: 3 },
  cellHead: { fontSize: 7.5, fontWeight: 'bold', color: DIM },
  // Codes, dates, counts and status words in a table's narrow columns.
  cell: { fontSize: 8.5 },
  small: { fontSize: 8.5, color: DIM, lineHeight: 1.5 },
  disclaimer: { fontSize: 8, color: FAINT, lineHeight: 1.6, marginTop: 4 },
});

export const DIRECTION_COLOR: Record<string, string> = {
  supports: '#2e7d32',
  contradicts: '#c62828',
  neutral: FAINT,
};

// ---------------------------------------------------------------- shared parts

// A blue page: the name, what it is, its title and subject, then the mark as a
// screen of dots beside a note on where the report comes from.
export function PdfCover({ kindLabel, title, subject, metaLines }: {
  kindLabel: string;
  title: string;
  subject: string | null;
  metaLines: string[];
}): ReactNode {
  return (
    <Page size="A4" style={s.cover}>
      <NameMark name="halftone" size={30} color="#ffffff" />
      <Text style={s.coverKind}>{kindLabel}</Text>
      <Text style={s.coverTitle}>{title}</Text>
      {subject && <Text style={s.coverSubject}>{subject}</Text>}
      <View style={s.coverFoot}>
        <ScreenH size={210} color="#ffffff" />
        <View style={s.coverNote}>
          {metaLines.map((l, i) => <Text key={i} style={s.coverMeta}>{l}</Text>)}
          <Text style={[s.coverMeta, { marginTop: 8 }]}>
            Written from what Halftone tracks: signals, testable claims, and the evidence for and against
            them. Every citation leads to a record you can open.
          </Text>
        </View>
      </View>
    </Page>
  );
}

export function PdfFooter({ label, inset = 52, bottom = 28 }: { label: string; inset?: number; bottom?: number }): ReactNode {
  // Two react-pdf 4.6 + React 19 landmines encoded here: (1) fixed elements
  // must be mounted LAST inside their Page or they silently fail to render;
  // (2) the render-prop Text (the documented page-number pattern) never renders
  // at all in this stack, so the footer is a static label without page numbers.
  return <Text fixed style={[s.footer, { left: inset, right: inset, bottom }]}>{label}</Text>;
}

export function SectionHead({ children }: { children: ReactNode }): ReactNode {
  // Never the last thing on a page: it moves on with the text it heads.
  return <Text style={s.sectionHead} minPresenceAhead={70}>{children}</Text>;
}

export function StatBand({ cells }: { cells: { n: string | number; label: string; tone?: string }[] }): ReactNode {
  return (
    <View style={s.statBand}>
      {cells.map((c, i) => (
        <View key={i} style={s.statCell}>
          <Text style={c.tone ? [s.statN, { color: c.tone }] : s.statN}>{String(c.n)}</Text>
          <Text style={s.statL}>{c.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function Callout({ children, tint = TINT }: { children: ReactNode; tint?: string }): ReactNode {
  return <View style={[s.callout, { backgroundColor: tint }]}>{children}</View>;
}

export function Disclaimer({ generatedAt }: { generatedAt: string }): ReactNode {
  return (
    <View wrap={false} style={{ marginTop: 24 }}>
      <Text style={s.disclaimer}>
        Methodology: the data half of this report (counts, directions, spans, coverage statements) is
        computed deterministically from the Halftone database. The narrative half is drafted by an AI
        model (Claude) over that frozen evidence pack only, then passed through a citation gate: any
        link the pack cannot vouch for is removed before rendering. Statistics in the prose come from
        the computed figures. Written {dateLabel(generatedAt.slice(0, 10))}.
      </Text>
      <Text style={s.disclaimer}>
        Halftone is an orientation tool, not a research product: it maps where the disagreement
        is and what evidence would move it. Nothing here is investment, legal, or professional advice.
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------- HTML → PDF

const isEl = (n: Node): n is HTMLElement => n.nodeType === NodeType.ELEMENT_NODE;
const tagOf = (el: HTMLElement) => el.tagName?.toLowerCase();

function inline(nodes: Node[], origin: string, key: string, link: string): ReactNode[] {
  const out: ReactNode[] = [];
  nodes.forEach((n, i) => {
    const k = `${key}-${i}`;
    if (n.nodeType === NodeType.TEXT_NODE) {
      if (n.text) out.push(n.text);
      return;
    }
    if (!isEl(n)) return;
    const tag = tagOf(n);
    if (tag === 'a') {
      const href = n.getAttribute('href') || '';
      const src = href.startsWith('/') ? origin + href : href;
      out.push(<Link key={k} src={src} style={[s.link, { color: link }]}>{inline(n.childNodes, origin, k, link)}</Link>);
    } else if (tag === 'strong' || tag === 'b') {
      out.push(<Text key={k} style={s.bold}>{inline(n.childNodes, origin, k, link)}</Text>);
    } else if (tag === 'em' || tag === 'i') {
      out.push(<Text key={k} style={s.italic}>{inline(n.childNodes, origin, k, link)}</Text>);
    } else if (tag === 'u') {
      out.push(<Text key={k} style={s.underline}>{inline(n.childNodes, origin, k, link)}</Text>);
    } else if (tag === 'code') {
      out.push(...inline(n.childNodes, origin, k, link)); // record codes read fine in the text face
    } else if (tag === 'br') {
      out.push('\n');
    } else {
      out.push(...inline(n.childNodes, origin, k, link));
    }
  });
  return out;
}

function blocks(root: HTMLElement, origin: string, keyBase: string, link: string): ReactNode[] {
  const out: ReactNode[] = [];
  root.childNodes.forEach((n, i) => {
    const k = `${keyBase}-${i}`;
    if (n.nodeType === NodeType.TEXT_NODE) {
      const t = n.text.trim();
      if (t) out.push(<Text key={k} style={s.para}>{t}</Text>);
      return;
    }
    if (!isEl(n)) return;
    const tag = tagOf(n);
    if (tag === 'p') {
      out.push(<Text key={k} style={s.para}>{inline(n.childNodes, origin, k, link)}</Text>);
    } else if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      out.push(<Text key={k} style={[s.para, s.bold]}>{inline(n.childNodes, origin, k, link)}</Text>);
    } else if (tag === 'ul' || tag === 'ol') {
      const lis = n.childNodes.filter((c) => isEl(c) && tagOf(c) === 'li') as HTMLElement[];
      lis.forEach((li, j) => {
        out.push(
          <View key={`${k}-${j}`} style={s.li}>
            <Text style={s.bullet}>{tag === 'ol' ? `${j + 1}.` : '•'}</Text>
            <Text style={s.liText}>{inline(li.childNodes, origin, `${k}-${j}`, link)}</Text>
          </View>
        );
      });
    } else if (tag === 'blockquote') {
      out.push(<View key={k} style={s.bq}><Text style={s.para}>{inline(n.childNodes, origin, k, link)}</Text></View>);
    } else if (tag === 'br') {
      // skip
    } else {
      out.push(...blocks(n, origin, k, link));
    }
  });
  return out;
}

export function Html({ html, origin, link = BLUE }: { html: string; origin: string; link?: string }): ReactNode {
  return <View>{blocks(parse(html), origin, 'blk', link)}</View>;
}

export { Document, Page, View, Text, Link };
