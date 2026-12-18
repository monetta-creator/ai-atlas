import { renderToBuffer, StyleSheet } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import {
  registerFonts, Html, PdfFooter, Document, Page, View, Text, Link, INK, DIM, FAINT, LINE,
} from './shell';
import { EditionArt, NameMark } from './brand';
import { YELLOW } from '../newsletters/art';
import type { PaperModel, PaperBrief, PaperFront, PaperDesk } from '../edition/paper';

// The Daily Edition as a newspaper: one flowing US Letter page (612 x 792pt)
// with narrow margins that react-pdf paginates to three or four pages by
// content. Blocks that must stay whole carry wrap={false} and are each well
// under a third of a page, so the white space at a page end stays small. The
// column is two side-by-side text columns balanced by character count and
// kept whole: at the 550-word cap it is ~60% of a Letter page, well under
// react-pdf's clip threshold, so it moves whole to the next page when it does
// not fit under the front, rather than splitting mid-column. Section order
// is chosen for packing, not only editorially: the two blocks kept whole (the
// column, ~55% of a page; Things happen, ~40-60%) cannot share a page, so the
// flowing sections (research, builders: small wrap={false} rows) sit between
// them and fill what each leaves. Three to four pages. The masthead is the
// same picture the email and the web page open with (lib/newsletters/art.ts).

const UP = '#2e7d32';
const DOWN = '#c62828';

const MAST_H = 112;

const p = StyleSheet.create({
  page: {
    paddingTop: 24, paddingHorizontal: 28, paddingBottom: 34,
    fontFamily: 'Schibsted', fontSize: 8.5, color: INK, lineHeight: 1.35,
  },
  // Full bleed: it undoes the page's own padding.
  masthead: { height: MAST_H, marginTop: -24, marginHorizontal: -28, backgroundColor: YELLOW },
  mastArt: { position: 'absolute', left: 0, top: 0 },
  mastName: { position: 'absolute', left: 28, top: 15 },
  mastRight: { position: 'absolute', right: 28, top: 22, alignItems: 'flex-end' },
  dateline: { fontSize: 9, fontWeight: 'bold' },
  online: { fontSize: 8, color: INK, textDecoration: 'underline', marginTop: 1 },

  almanac: { flexDirection: 'row', alignItems: 'center', paddingTop: 9, paddingBottom: 2 },
  statCell: { paddingRight: 13 },
  statN: { fontSize: 12, fontWeight: 'bold', letterSpacing: -0.2, lineHeight: 1.1 },
  statL: { fontSize: 6.5, color: FAINT, marginTop: 1 },
  marketRow: { flexDirection: 'row', flex: 1, justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', paddingLeft: 6 },
  market: { flexDirection: 'row', alignItems: 'baseline', marginLeft: 9 },
  marketLabel: { fontSize: 6.5, fontWeight: 'bold', color: INK },
  marketPrice: { fontSize: 6.5, color: DIM, marginLeft: 3 },
  marketChg: { fontSize: 6.5, marginLeft: 3 },

  lead: { paddingTop: 11, paddingBottom: 9, borderBottomWidth: 0.5, borderBottomColor: LINE },
  leadHed: { fontSize: 21, fontWeight: 'bold', letterSpacing: -0.5, lineHeight: 1.12, marginBottom: 4 },
  leadWhy: { fontSize: 9.5, lineHeight: 1.4 },
  numbersLine: { fontSize: 8, color: DIM, marginTop: 3 },
  coverage: { fontSize: 7, color: FAINT, marginTop: 2 },
  goDeeper: { fontSize: 7.5, fontWeight: 'bold', color: INK, textDecoration: 'underline', marginTop: 3 },

  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cellHalf: { width: '50%', paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: LINE },
  cellFull: { width: '100%', paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: LINE },
  cellLeft: { paddingRight: 9 },
  cellRight: { paddingLeft: 9 },
  itemHed: { fontSize: 11.5, fontWeight: 'bold', letterSpacing: -0.15, lineHeight: 1.18, marginBottom: 2.5 },
  itemWhy: { fontSize: 8.5, lineHeight: 1.35 },

  kicker: { fontSize: 8, fontWeight: 'bold', color: DIM, marginBottom: 3 },
  sectionHead: { fontSize: 12.5, fontWeight: 'bold', letterSpacing: -0.2, lineHeight: 1.2, color: INK, marginTop: 12, marginBottom: 3 },

  industry: { marginTop: 9 },
  industryRow: { flexDirection: 'row' },
  industryCell: { flex: 1, paddingRight: 8 },

  columnWrap: { marginTop: 12, padding: 12, backgroundColor: '#fff5d1' },
  columnTitle: { fontSize: 15, fontWeight: 'bold', letterSpacing: -0.3, lineHeight: 1.15, marginBottom: 6 },
  columnRow: { flexDirection: 'row', alignItems: 'flex-start' },
  columnHalf: { flex: 1, fontSize: 8.4, lineHeight: 1.35 },
  columnGap: { width: 14 },

  deskGrid: { flexDirection: 'row', alignItems: 'flex-start' },
  deskCell: { flex: 1 },
  deskGap: { width: 12 },
  desk: { marginBottom: 7 },
  deskHead: { fontSize: 8.5, fontWeight: 'bold', color: INK, paddingBottom: 1.5, borderBottomWidth: 1, borderBottomColor: YELLOW },
  brief: { paddingTop: 4, paddingBottom: 1 },
  briefHed: { fontSize: 8, lineHeight: 1.3, color: INK, textDecoration: 'none' },
  briefMeta: { fontSize: 6.5, color: FAINT, marginTop: 0.5 },

  paper: { width: '50%', paddingVertical: 3 },
  paperTitle: { fontSize: 8.5, fontWeight: 'bold', lineHeight: 1.3, color: INK, textDecoration: 'none' },
  paperCares: { fontSize: 7.5, color: DIM, lineHeight: 1.35, marginTop: 1 },
  paperKicker: { fontSize: 6.5, lineHeight: 1, color: FAINT, marginLeft: 3 },
  marksRow: { flexDirection: 'row', alignItems: 'center', height: 10 },
  mark: { width: 4.5, height: 4.5, marginRight: 2, borderRadius: 2.25, backgroundColor: INK },
  markEmpty: { width: 4.5, height: 4.5, marginRight: 2, borderRadius: 2.25, borderWidth: 0.5, borderColor: FAINT },

  hnRow: { flexDirection: 'row', alignItems: 'baseline', paddingVertical: 1.5 },
  hnTitle: { fontSize: 8, color: INK, flex: 1, textDecoration: 'none' },
  hnMeta: { fontSize: 6.5, color: FAINT, marginLeft: 6 },

  buildersRow: { flexDirection: 'row', alignItems: 'flex-start' },
  buildersReads: { flex: 3 },
  buildersWide: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  buildersHalf: { width: '48.5%', marginBottom: 7 },
  buildersReleases: { flex: 2 },
  buildersGap: { width: 14 },
  buildersLine: { fontSize: 7.5, color: DIM, lineHeight: 1.3, marginTop: 1 },
  releaseRow: { paddingTop: 4, paddingBottom: 1 },
  releaseProduct: { fontSize: 8, fontWeight: 'bold', color: INK, textDecoration: 'none' },
  releaseTitle: { fontSize: 8, color: INK, marginTop: 1, textDecoration: 'none' },
  releaseMeta: { fontSize: 6.5, color: FAINT, marginTop: 1 },

  sourcesLine: { fontSize: 7.2, color: DIM, lineHeight: 1.5 },
  blind: { width: '50%', paddingRight: 12, fontSize: 8, lineHeight: 1.3, color: INK, textDecoration: 'none', marginBottom: 3 },
  footerNote: { fontSize: 6.8, color: FAINT, lineHeight: 1.45, marginTop: 10 },
});

// ---------------------------------------------------------------- parts

function FrontLead({ item }: { item: PaperFront }): ReactNode {
  return (
    <View wrap={false} style={p.lead}>
      <Text style={p.leadHed}>{item.headline}</Text>
      <Text style={p.leadWhy}>{item.why}</Text>
      {item.numbers && <Text style={p.numbersLine}>{item.numbers}</Text>}
      {item.coverage && <Text style={p.coverage}>{item.coverage}</Text>}
      <Link src={item.href} style={p.goDeeper}>{item.label}</Link>
    </View>
  );
}

function FrontCell({ item, side }: { item: PaperFront; side: 'left' | 'right' | 'full' }): ReactNode {
  const style = side === 'full' ? p.cellFull : side === 'left' ? [p.cellHalf, p.cellLeft] : [p.cellHalf, p.cellRight];
  return (
    <View wrap={false} style={style}>
      <Text style={p.itemHed}>{item.headline}</Text>
      <Text style={p.itemWhy}>{item.why}</Text>
      {item.numbers && <Text style={p.numbersLine}>{item.numbers}</Text>}
      {item.coverage && <Text style={p.coverage}>{item.coverage}</Text>}
      <Link src={item.href} style={p.goDeeper}>{item.label}</Link>
    </View>
  );
}

function BriefRow({ b }: { b: PaperBrief }): ReactNode {
  const meta = [b.domain, b.tier != null ? `T${b.tier}` : null, b.inAtlas ? 'in Halftone' : null].filter(Boolean).join(' · ');
  return (
    <View style={p.brief}>
      <Link src={b.href} style={p.briefHed}>{b.headline}</Link>
      <Text style={p.briefMeta}>{meta}</Text>
    </View>
  );
}

function DeskBlock({ desk }: { desk: PaperDesk }): ReactNode {
  return (
    <View style={p.desk}>
      <Text style={p.deskHead}>{`${desk.label} · ${desk.items.length}`}</Text>
      {desk.items.map((b) => <BriefRow key={b.href + b.headline} b={b} />)}
    </View>
  );
}

// The kicker is a " · "-joined line; Contradicts, when present, is
// the one part rendered in the down red rather than the line's faint tone.
function KickerLine({ kicker }: { kicker: string }): ReactNode {
  const parts = kicker.split(' · ');
  return (
    <Text style={p.paperKicker}>
      {parts.map((part, i) => (
        <Text key={i} style={part === 'Contradicts' ? { color: DOWN } : undefined}>
          {i > 0 ? ` · ${part}` : part}
        </Text>
      ))}
    </Text>
  );
}

function Paper({ m, docTitle }: { m: PaperModel; docTitle: string }): ReactNode {
  return (
    <Document title={docTitle} author="Halftone">
      <Page size="LETTER" style={p.page}>
        <View style={p.masthead}>
          <View style={p.mastArt}><EditionArt {...m.masthead.art} box={{ w: 612, h: MAST_H, top: 54 }} /></View>
          <View style={p.mastName}><NameMark name="edition" size={40} color={INK} /></View>
          <View style={p.mastRight}>
            <Text style={p.dateline}>{`${m.masthead.dateline}, ${m.masthead.issue}`}</Text>
            <Link src={m.masthead.onlineUrl} style={p.online}>Read this edition online</Link>
          </View>
        </View>

        <View style={p.almanac}>
          {m.numbers.map((c) => (
            <View key={c.label} style={p.statCell}>
              <Text style={p.statN}>{String(c.n)}</Text>
              <Text style={p.statL}>{c.label}</Text>
            </View>
          ))}
          {m.markets.length > 0 && (
            <View style={p.marketRow}>
              {m.markets.map((mk) => (
                <View key={mk.label} style={p.market}>
                  <Text style={p.marketLabel}>{mk.label}</Text>
                  <Text style={p.marketPrice}>{mk.price}</Text>
                  <Text style={[p.marketChg, { color: mk.dir === 'up' ? UP : mk.dir === 'down' ? DOWN : FAINT }]}>{mk.change}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {m.lead && <FrontLead item={m.lead} />}
        {m.secondary.length > 0 && (
          <View style={p.grid}>
            {/* An odd last item spans the row instead of leaving a hole beside it. */}
            {m.secondary.map((it, i) => (
              <FrontCell
                key={it.href + i}
                item={it}
                side={i === m.secondary.length - 1 && m.secondary.length % 2 === 1 ? 'full' : i % 2 === 0 ? 'left' : 'right'}
              />
            ))}
          </View>
        )}

        {m.industry.length > 0 && (
          <View wrap={false} style={p.industry}>
            <Text style={p.kicker}>Elsewhere in financial services</Text>
            <View style={p.industryRow}>
              {m.industry.map((b) => (
                <View key={b.href} style={p.industryCell}>
                  <Link src={b.href} style={p.briefHed}>{b.headline}</Link>
                  <Text style={p.briefMeta}>{[b.domain, b.tier != null ? `T${b.tier}` : null].filter(Boolean).join(' · ')}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {m.column && (
          <View wrap={false} style={p.columnWrap}>
            <Text style={p.kicker}>The column</Text>
            <Text style={p.columnTitle}>{m.column.title}</Text>
            <View style={p.columnRow}>
              <View style={p.columnHalf}><Html html={m.column.halves[0]} origin="" link={INK} /></View>
              {m.column.halves[1] && (
                <>
                  <View style={p.columnGap} />
                  <View style={p.columnHalf}><Html html={m.column.halves[1]} origin="" link={INK} /></View>
                </>
              )}
            </View>
          </View>
        )}

        {m.research.length > 0 && (
          <View>
            <Text style={p.sectionHead} minPresenceAhead={50}>{m.researchHead}</Text>
            <View style={p.grid}>
              {m.research.map((r, i) => (
                <View key={r.href} wrap={false} style={[p.paper, i % 2 === 0 ? p.cellLeft : { paddingLeft: 9 }]}>
                  <View style={p.marksRow}>
                    {[0, 1, 2].map((idx) => (
                      <View key={idx} style={idx < r.marks ? p.mark : p.markEmpty} />
                    ))}
                    {r.kicker && <KickerLine kicker={r.kicker} />}
                  </View>
                  <Link src={r.href} style={p.paperTitle}>{r.title}</Link>
                  {r.dek && <Text style={p.paperCares}>{r.dek}</Text>}
                </View>
              ))}
            </View>
          </View>
        )}

        {m.builders ? (
          <View>
            <Text style={p.sectionHead} minPresenceAhead={50}>What builders are reading</Text>
            <View style={p.buildersRow}>
              <View style={m.builders.releases.length ? p.buildersReads : p.buildersWide}>
                {m.builders.groups.map((g) => (
                  <View key={g.label} wrap={false} style={m.builders!.releases.length ? p.desk : p.buildersHalf}>
                    <Text style={p.deskHead}>{g.label}</Text>
                    {g.items.map((it) => (
                      <View key={it.href + it.title} style={p.brief}>
                        <Link src={it.href} style={p.briefHed}>{it.title}</Link>
                        {it.line && <Text style={p.buildersLine}>{it.line}</Text>}
                        <Text style={p.briefMeta}>{it.meta}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
              {m.builders.releases.length > 0 && (
                <>
                  <View style={p.buildersGap} />
                  <View style={p.buildersReleases}>
                    <Text style={p.deskHead}>Vendor releases</Text>
                    {m.builders.releases.map((rel, i) => (
                      <View key={rel.productHref + i} wrap={false} style={p.releaseRow}>
                        <Link src={rel.productHref} style={p.releaseProduct}>{rel.productName}</Link>
                        {rel.href
                          ? <Link src={rel.href} style={p.releaseTitle}>{rel.title}</Link>
                          : <Text style={p.releaseTitle}>{rel.title}</Text>}
                        <Text style={p.releaseMeta}>{rel.meta}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </View>
          </View>
        ) : (
          m.hn.length > 0 && (
            <View wrap={false}>
              <Text style={p.sectionHead} minPresenceAhead={50}>What builders are reading on Hacker News</Text>
              {m.hn.map((h) => (
                <View key={h.href} style={p.hnRow}>
                  <Link src={h.href} style={p.hnTitle}>{h.title}</Link>
                  <Text style={p.hnMeta}>{h.meta}</Text>
                </View>
              ))}
            </View>
          )
        )}

        {m.deskColumns.length > 0 && (
          // The whole section is one block kept whole, heading included: 23
          // briefs balanced into three columns are ~40% of a Letter page, so
          // it moves to the next page as a unit instead of splitting (a flex
          // row of columns that starts mid-page strands columns; a wrap grid
          // strands cells; whole rows of three waste height under a tall desk).
          <View wrap={false}>
            <Text style={p.sectionHead} minPresenceAhead={50}>Things happen</Text>
            <View style={p.deskGrid}>
              {m.deskColumns.map((col, i) => (
                <View key={i} style={[p.deskCell, i > 0 ? { paddingLeft: 12 } : {}]}>
                  {col.map((d) => <DeskBlock key={d.label} desk={d} />)}
                </View>
              ))}
            </View>
          </View>
        )}

        {m.sourcesLine && (
          <View wrap={false}>
            <Text style={p.sectionHead} minPresenceAhead={50}>{m.sourcesHead}</Text>
            <Text style={p.sourcesLine}>{m.sourcesLine}</Text>
          </View>
        )}

        {m.blindSpots.length > 0 && (
          <View wrap={false}>
            <Text style={p.sectionHead} minPresenceAhead={50}>Blind spots: stories we know we missed</Text>
            <View style={p.grid}>
              {m.blindSpots.map((b, i) => (
                b.href
                  ? <Link key={i} src={b.href} style={p.blind}>{b.headline}</Link>
                  : <Text key={i} style={p.blind}>{b.headline}</Text>
              ))}
            </View>
          </View>
        )}

        <Text style={p.footerNote}>{m.footer}</Text>
        <PdfFooter inset={28} bottom={15} label={`Daily Edition · ${m.masthead.dateLabel} · Halftone`} />
      </Page>
    </Document>
  );
}

export async function renderEditionPaperPdf(m: PaperModel, docTitle: string): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<Paper m={m} docTitle={docTitle} />);
}
