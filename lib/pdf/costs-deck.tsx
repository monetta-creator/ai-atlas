import {
  renderToBuffer, Document, Page, View, Text, StyleSheet, Svg, Rect, Line, Link, Image,
} from '@react-pdf/renderer';
import { monogram } from '@/lib/logo';
import { dateLabel } from '@/lib/format';
import type { ReactNode } from 'react';
import type { CostDeck, DeckSlide, DeckStat } from '@/lib/costs-deck';
import { registerFonts, BLUE, INK, DIM, FAINT, LINE, TINT, WASH, PdfFooter, StatBand } from './shell';
import { NameMark, ScreenH } from './brand';
import { YELLOW } from '@/lib/newsletters/art';

// The deck renderer serves more than one deck (the cost report and the
// ingestion story). React context is off the table in a server module (the
// Next bundler rejects createContext imports even though react-pdf runs its
// own reconciler), so the footer label is module state and renders are
// serialized through a promise chain: no two decks can interleave, so the
// label can never bleed across documents.
export type DeckTone = 'blue' | 'yellow'; // yellow is the Daily Edition's
let currentFooterLabel = 'Cost report';
let currentTone: DeckTone = 'blue';
let renderChain: Promise<unknown> = Promise.resolve();
// What marks a slide as this deck's own: the Daily Edition keeps its yellow.
const accent = () => (currentTone === 'yellow' ? { text: INK, tint: '#fff5d1', mark: YELLOW } : { text: BLUE, tint: TINT, mark: BLUE });
function DeckFooter(): ReactNode {
  return <PdfFooter label={currentFooterLabel} inset={PAD} bottom={20} />;
}

// The 16:9 PDF export of the cost deck: one Page (960x540, true 16:9) per
// DeckSlide. Renders EXACTLY the CostDeck payload built by buildCostDeckData
// (lib/costs-deck.ts) - no reformatting of already-formatted strings, only
// the raw-number fields get formatted here. Same visual language as the other
// PDF exports (lib/pdf/shell.tsx): a full-colour title slide, then white
// slides led by their headline, PdfFooter mounted last on every page. Own
// StyleSheet proportioned for the 960x540 canvas rather than A4.

const PAGE_SIZE: [number, number] = [960, 540];
const PAD = 44;
const CONTENT_W = 960 - PAD * 2; // 872

const usd0 = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const usd2 = (n: number): string => `$${n.toFixed(2)}`;

const s = StyleSheet.create({
  page: {
    paddingTop: 40, paddingHorizontal: PAD, paddingBottom: 46,
    fontFamily: 'Schibsted', fontSize: 11, color: INK, lineHeight: 1.4,
    backgroundColor: '#ffffff',
  },
  body: { paddingBottom: 4 },
  bodyCenter: { flexGrow: 1, justifyContent: 'center' },
  kicker: { fontSize: 11, fontWeight: 'bold', color: BLUE, marginBottom: 4 },
  title: { fontSize: 27, fontWeight: 'bold', letterSpacing: -0.6, lineHeight: 1.15, color: INK, marginBottom: 14, maxWidth: 820 },
  // Positioned absolute (never part of normal flow) so it can never push a
  // slide's content past the 540pt page and trigger a page split: it always
  // sits in the same spot, just above the footer, whatever the body's height.
  takeawayAbsolute: {
    position: 'absolute', left: PAD, right: PAD, bottom: 44,
    paddingHorizontal: 14, paddingTop: 7, paddingBottom: 8, backgroundColor: TINT,
  },
  takeawayLabel: { fontSize: 8.5, fontWeight: 'bold', color: BLUE, marginBottom: 1 },
  takeawayText: { fontSize: 10.5, color: INK, lineHeight: 1.4, maxWidth: CONTENT_W - 40 },

  // cover / title slide
  cover: { paddingTop: 44, paddingHorizontal: 52, paddingBottom: 40, fontFamily: 'Schibsted' },
  coverText: { width: 500, marginTop: 58 },
  coverTitle: { fontSize: 42, fontWeight: 'bold', letterSpacing: -1.1, lineHeight: 1.08, marginBottom: 12 },
  coverSubtitle: { fontSize: 14, lineHeight: 1.45, marginBottom: 22 },
  bigStatN: { fontSize: 40, fontWeight: 'bold', letterSpacing: -1, lineHeight: 1.05 },
  bigStatL: { fontSize: 11, marginTop: 4, maxWidth: 420, lineHeight: 1.4 },
  coverArt: { position: 'absolute', right: 52, top: 112 },
  coverDate: { position: 'absolute', left: 52, bottom: 36, fontSize: 10.5 },

  // divider slide
  dividerTitle: { fontSize: 46, fontWeight: 'bold', letterSpacing: -1.2, lineHeight: 1.08, maxWidth: 760 },
  dividerSubtitle: { fontSize: 14, lineHeight: 1.5, marginTop: 14, maxWidth: 560 },

  // dominant figure (bill slide)
  dominantRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 18 },
  dominantN: { fontSize: 40, fontWeight: 'bold', letterSpacing: -1, color: BLUE, lineHeight: 1.05 },
  dominantL: { fontSize: 10, color: DIM, marginLeft: 14, marginBottom: 6, maxWidth: 380, lineHeight: 1.4 },

  // generic section label
  sectionLabel: { fontSize: 10, fontWeight: 'bold', color: INK, marginBottom: 5 },

  // bill: fixed table
  fixedRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 5 },
  fixedName: { flex: 1, fontSize: 10 },
  fixedNote: { fontSize: 8, color: DIM, marginTop: 1 },
  fixedUsd: { fontFamily: 'JetBrains', fontSize: 10, width: 60, textAlign: 'right' },
  fixedTotalRow: { flexDirection: 'row', borderTopWidth: 1.5, borderTopColor: INK, paddingTop: 6, marginTop: 2 },
  fixedTotalLabel: { flex: 1, fontSize: 10, fontWeight: 'bold' },
  fixedTotalUsd: { fontFamily: 'JetBrains', fontSize: 10, width: 60, textAlign: 'right', fontWeight: 'bold' },

  // generic table (table / bar-table / matrix)
  tableHead: { flexDirection: 'row', borderBottomWidth: 1.5, borderBottomColor: INK, paddingBottom: 5, marginBottom: 2 },
  tableHeadCell: { flex: 1, fontSize: 8.5, fontWeight: 'bold', color: DIM, paddingRight: 8 },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 4, alignItems: 'flex-start' },
  tableCell: { flex: 1, fontSize: 9.5, lineHeight: 1.35, paddingRight: 8 },
  tableCellMono: { fontFamily: 'JetBrains' },
  tableCellRight: { textAlign: 'right' },
  tableNote: { fontSize: 8.5, color: DIM, marginTop: 8, lineHeight: 1.5 },

  // bar-table (up to 9 rows: kept tight so 9 rows plus the head never crowds
  // the absolute takeaway band)
  barRowLabel: { width: 190 },
  barLabelText: { fontSize: 9.5, fontWeight: 'bold', lineHeight: 1.2 },
  barSubText: { fontSize: 7, color: DIM, marginTop: 0.5, lineHeight: 1.2 },
  barCols: { flexDirection: 'row', flex: 1 },
  barColCell: { flex: 1, fontFamily: 'JetBrains', fontSize: 9, textAlign: 'right', paddingRight: 6 },
  barColHead: { flex: 1, fontSize: 7.5, fontWeight: 'bold', color: DIM, textAlign: 'right', paddingRight: 6, lineHeight: 1.2 },

  // before-after: five fixed-width columns in plain column flow (label,
  // before stat, arrow, after stat, factor chip) - nothing absolutely
  // positioned, so a number can never render on top of its own label.
  pairRow: {
    flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14,
    borderBottomWidth: 1, borderBottomColor: LINE, paddingBottom: 12,
  },
  pairLabelCol: { width: 174, paddingRight: 10 },
  pairLabelText: { fontSize: 10, fontWeight: 'bold', lineHeight: 1.3 },
  pairBeforeCol: { width: 227, paddingRight: 10 },
  pairBeforeN: { fontSize: 15, fontWeight: 'bold', color: DIM, lineHeight: 1.2 },
  pairBeforeL: { fontSize: 7.5, color: DIM, marginTop: 2, lineHeight: 1.3 },
  pairArrowCol: { width: 44, alignItems: 'center', paddingTop: 4 },
  pairArrowText: { fontSize: 15, color: DIM },
  pairAfterCol: { width: 279, paddingRight: 10 },
  pairAfterN: { fontSize: 20, fontWeight: 'bold', letterSpacing: -0.4, color: BLUE, lineHeight: 1.2 },
  pairAfterL: { fontSize: 7.5, color: DIM, marginTop: 2, lineHeight: 1.3 },
  pairFactorCol: { width: 131 },
  pairFactorBadge: { backgroundColor: TINT, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start' },
  pairFactorText: { fontSize: 9.5, fontWeight: 'bold', color: BLUE },

  // stat-grid
  statGridRow: { flexDirection: 'row', backgroundColor: WASH, marginBottom: 10 },
  statGridCell: { flex: 1, paddingVertical: 14, paddingHorizontal: 16 },
  statGridN: { fontSize: 23, fontWeight: 'bold', letterSpacing: -0.5, color: INK, lineHeight: 1.1 },
  statGridL: { fontSize: 9, fontWeight: 'bold', color: DIM, marginTop: 4, lineHeight: 1.35 },
  statGridSub: { fontSize: 8, color: FAINT, marginTop: 2, lineHeight: 1.3 },

  // matrix (8 rows: kept tight so they never crowd the absolute takeaway band)
  matrixHeadCell: { flex: 1, fontSize: 7.5, fontWeight: 'bold', color: DIM, textAlign: 'center', lineHeight: 1.25, paddingHorizontal: 3 },
  matrixLabelCell: { flex: 1.7, fontSize: 8.5, lineHeight: 1.2, paddingRight: 8 },
  matrixValCell: { flex: 1, fontSize: 9, textAlign: 'center' },

  // forecast chart
  chartYMax: { fontSize: 8.5, color: FAINT, marginBottom: 4 },
  chartWrap: { position: 'relative' },
  chartLabel: { position: 'absolute', fontSize: 8, color: DIM },

  // price-compare: the ours callout, one hero row per comp (category / big
  // range / thin log bar under it / loud multiple chip), then a small-print
  // sources block. Heights are budgeted tight (ours ~60pt, rows ~50pt each,
  // sources ~50pt, all with lineHeight pinned rather than inherited) so 5
  // rows never crowd the absolute takeaway band.
  priceOursBox: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: TINT, paddingVertical: 6, paddingHorizontal: 14,
    marginBottom: 6,
  },
  priceOursN: { fontSize: 25, fontWeight: 'bold', letterSpacing: -0.6, color: BLUE, lineHeight: 1.1, marginRight: 16 },
  priceOursLabel: { fontSize: 10, fontWeight: 'bold', color: INK, lineHeight: 1.15 },
  priceOursUnit: { fontSize: 8, color: DIM, marginTop: 2, lineHeight: 1.15 },

  priceRow: {
    flexDirection: 'row', alignItems: 'center',
    borderBottomWidth: 1, borderBottomColor: LINE,
    paddingVertical: 3,
  },
  priceCatCol: { paddingRight: 8 },
  priceCatLabel: { fontSize: 9, fontWeight: 'bold', lineHeight: 1.15 },
  priceCatExample: { fontSize: 7, color: DIM, marginTop: 1, lineHeight: 1.15 },
  priceRangeCol: { paddingRight: 10 },
  priceRangeN: { fontWeight: 'bold', fontSize: 18, letterSpacing: -0.4, color: INK, lineHeight: 1.1 },
  priceRangeUnit: { fontSize: 7, color: DIM, marginTop: 1, lineHeight: 1.15 },
  priceBarWrap: { marginTop: 3 },
  priceChipCol: { alignItems: 'center' },
  priceChip: { backgroundColor: BLUE, paddingVertical: 4, paddingHorizontal: 4, alignItems: 'center', width: '100%' },
  priceChipN: { fontWeight: 'bold', fontSize: 12, color: '#ffffff', lineHeight: 1.05, textAlign: 'center' },
  priceChipCaption: { fontSize: 6.5, color: '#ffffff', marginTop: 1, textAlign: 'center', lineHeight: 1.15 },

  priceSourcesBlock: { marginTop: 5 },
  priceSourceLabel: { fontWeight: 'bold' },
  priceSourceLine: { fontSize: 6.5, color: DIM, marginBottom: 1.5, lineHeight: 1.2 },

  // bullets: a vertical list, bold lead then body text, one small square
  // marker per row. Generous spacing budgeted for 3-5 rows above the
  // absolute takeaway band.
  bulletsList: { flexGrow: 1, justifyContent: 'center', marginTop: 6 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 18 },
  bulletMark: { width: 6, height: 6, borderRadius: 3, marginTop: 5, marginRight: 12, backgroundColor: BLUE },
  bulletCopy: { fontSize: 11, lineHeight: 1.5, color: DIM },
  bulletLead: { fontWeight: 'bold', color: INK },
  // A bullet whose lead links out (the edition deck's "go deeper" / source
  // items): the deck's accent, bold, no underline.
  bulletLeadLink: { fontWeight: 'bold', color: BLUE, textDecoration: 'none' },
  bulletMeta: { fontSize: 8, color: DIM, marginTop: 2, lineHeight: 1.3 },
});

// -------------------------------------------------------------- slide shell

function SlideBody({ kicker, title, children, takeaway }: {
  kicker: string;
  title: string;
  children: ReactNode;
  takeaway?: string;
}): ReactNode {
  return (
    <Page size={PAGE_SIZE} style={s.page}>
      <View style={s.body} wrap={false}>
        <Text style={[s.kicker, { color: accent().text }]}>{kicker}</Text>
        <Text style={s.title}>{title}</Text>
        {children}
      </View>
      {takeaway ? (
        <View style={[s.takeawayAbsolute, { backgroundColor: accent().tint }]} wrap={false}>
          <Text style={[s.takeawayLabel, { color: accent().text }]}>Takeaway</Text>
          <Text style={s.takeawayText}>{takeaway}</Text>
        </View>
      ) : null}
      <DeckFooter />
    </Page>
  );
}

// ------------------------------------------------------------------ title

const coverColors = () => (currentTone === 'yellow' ? { backgroundColor: YELLOW, color: INK } : { backgroundColor: BLUE, color: '#ffffff' });

function TitleSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'title' }> }): ReactNode {
  const tone = coverColors();
  return (
    <Page size={PAGE_SIZE} style={[s.cover, tone]}>
      <NameMark name={currentTone === 'yellow' ? 'edition' : 'halftone'} size={34} color={tone.color} />
      <View style={s.coverText}>
        <Text style={s.coverTitle}>{slide.title}</Text>
        <Text style={s.coverSubtitle}>{slide.subtitle}</Text>
        <Text style={s.bigStatN}>{slide.bigStat.n}</Text>
        <Text style={s.bigStatL}>{slide.bigStat.l}</Text>
      </View>
      <View style={s.coverArt}><ScreenH size={316} color={tone.color} /></View>
      <Text style={s.coverDate}>{`${slide.kicker}, ${dateLabel(slide.date) ?? slide.date}`}</Text>
    </Page>
  );
}

// ---------------------------------------------------------------- divider

function DividerSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'divider' }> }): ReactNode {
  return (
    <Page size={PAGE_SIZE} style={[s.cover, coverColors()]}>
      <View style={s.bodyCenter} wrap={false}>
        <Text style={{ fontSize: 13, fontWeight: 'bold', marginBottom: 6 }}>{slide.kicker}</Text>
        <Text style={s.dividerTitle}>{slide.title}</Text>
        <Text style={s.dividerSubtitle}>{slide.subtitle}</Text>
      </View>
    </Page>
  );
}

// -------------------------------------------------------------------- bill

function BillSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'bill' }> }): ReactNode {
  return (
    <SlideBody kicker={slide.kicker} title={slide.title} takeaway={slide.takeaway}>
      <View style={s.dominantRow}>
        <Text style={s.dominantN}>{usd0(slide.runningUsd)}</Text>
        <Text style={s.dominantL}>per month, all-in{'\n'}fixed platform plus metered intelligence</Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1, marginRight: 30 }}>
          <Text style={s.sectionLabel}>Fixed platform</Text>
          {slide.fixed.map((f, i) => (
            <View key={i} style={s.fixedRow} wrap={false}>
              <View style={s.fixedName}>
                <Text>{f.name}</Text>
                <Text style={s.fixedNote}>{f.note}</Text>
              </View>
              <Text style={s.fixedUsd}>{usd2(f.usd)}</Text>
            </View>
          ))}
          <View style={s.fixedTotalRow}>
            <Text style={s.fixedTotalLabel}>Fixed total, per month</Text>
            <Text style={s.fixedTotalUsd}>{usd2(slide.fixedTotalUsd)}</Text>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.sectionLabel}>Metered this month</Text>
          <StatBand cells={[
            { n: usd2(slide.mtdUsd), label: 'Month to date' },
            { n: usd2(slide.projectedUsd), label: 'Projected, full month' },
          ]} />
          <StatBand cells={[
            { n: usd2(slide.todayUsd), label: 'Today' },
            { n: usd2(slide.allTimeUsd), label: 'All time' },
            { n: slide.mtdCalls.toLocaleString('en-US'), label: 'Calls, this month' },
          ]} />
        </View>
      </View>
    </SlideBody>
  );
}

// --------------------------------------------------------------- bar-table

function BarTableSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'bar-table' }> }): ReactNode {
  const BAR_W = 220;
  const BAR_H = 10;
  return (
    <SlideBody kicker={slide.kicker} title={slide.title} takeaway={slide.takeaway}>
      <View style={{ flexDirection: 'row', marginBottom: 3 }}>
        <View style={s.barRowLabel} />
        <View style={{ width: BAR_W, marginRight: 12 }} />
        <View style={s.barCols}>
          {slide.colHeads.map((h, i) => <Text key={i} style={s.barColHead}>{h}</Text>)}
        </View>
      </View>
      {slide.rows.map((row, i) => {
        const w = Math.max(2, Math.round((row.value / slide.maxValue) * BAR_W));
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }} wrap={false}>
            <View style={s.barRowLabel}>
              <Text style={s.barLabelText}>{row.label}</Text>
              {row.sub && <Text style={s.barSubText}>{row.sub}</Text>}
            </View>
            <Svg width={BAR_W} height={BAR_H} style={{ marginRight: 12 }}>
              <Rect x={0} y={0} width={BAR_W} height={BAR_H} fill={LINE} />
              <Rect x={0} y={0} width={w} height={BAR_H} fill={BLUE} />
            </Svg>
            <View style={s.barCols}>
              {row.cols.map((c, j) => <Text key={j} style={s.barColCell}>{c}</Text>)}
            </View>
          </View>
        );
      })}
    </SlideBody>
  );
}

// ----------------------------------------------------------- forecast-chart

function ForecastChartSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'forecast-chart' }> }): ReactNode {
  const CHART_W = CONTENT_W;
  const CHART_H = 160;
  const all = [...slide.actual, ...slide.forecast];
  const yMax = Math.max(...all.map((d) => d.cost), 0.01);
  const n = Math.max(all.length, 1);
  const gap = 1.2;
  const barW = Math.max(1.5, (CHART_W - gap * (n - 1)) / n);
  const todayX = slide.actual.length * (barW + gap);

  return (
    <SlideBody kicker={slide.kicker} title={slide.title} takeaway={slide.takeaway}>
      <Text style={s.chartYMax}>{`y-max ${usd2(yMax)} / day`}</Text>
      <View style={s.chartWrap}>
        <Svg width={CHART_W} height={CHART_H}>
          <Rect x={0} y={0} width={CHART_W} height={CHART_H} fill="#ffffff" stroke={LINE} strokeWidth={1} />
          {all.map((d, i) => {
            const isForecast = i >= slide.actual.length;
            const h = Math.max(1, (d.cost / yMax) * (CHART_H - 18));
            const x = i * (barW + gap);
            const y = CHART_H - 18 - h;
            return (
              <Rect
                key={i} x={x} y={y} width={barW} height={h}
                fill={BLUE} fillOpacity={isForecast ? 0.35 : 1}
              />
            );
          })}
          <Line x1={todayX} y1={0} x2={todayX} y2={CHART_H - 18} stroke={INK} strokeWidth={1} strokeDasharray="3,2" />
        </Svg>
        <Text style={[s.chartLabel, { left: 8, top: 6 }]}>actual</Text>
        <Text style={[s.chartLabel, { left: todayX + 6, top: 6, color: INK }]}>today, forecast begins</Text>
      </View>
      <View style={{ flexDirection: 'row', marginTop: 14 }}>
        <View style={{ flex: 1 }}>
          <StatBand cells={[
            { n: usd0(slide.forecastSumUsd), label: 'Next 30 days, forecast, metered spend' },
            { n: usd0(slide.runRateUsd), label: 'Projected monthly run-rate, all-in' },
          ]} />
        </View>
      </View>
    </SlideBody>
  );
}

// ----------------------------------------------------------- before-after

function BeforeAfterSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'before-after' }> }): ReactNode {
  return (
    <SlideBody kicker={slide.kicker} title={slide.title} takeaway={slide.takeaway}>
      {slide.pairs.map((pair, i) => (
        <View key={i} style={s.pairRow} wrap={false}>
          <View style={s.pairLabelCol}>
            <Text style={s.pairLabelText}>{pair.label}</Text>
          </View>
          <View style={s.pairBeforeCol}>
            <Text style={s.pairBeforeN}>{pair.before.n}</Text>
            <Text style={s.pairBeforeL}>{pair.before.l}</Text>
          </View>
          <View style={s.pairArrowCol}>
            <Text style={s.pairArrowText}>{'→'}</Text>
          </View>
          <View style={s.pairAfterCol}>
            <Text style={s.pairAfterN}>{pair.after.n}</Text>
            <Text style={s.pairAfterL}>{pair.after.l}</Text>
          </View>
          <View style={s.pairFactorCol}>
            <View style={s.pairFactorBadge}>
              <Text style={s.pairFactorText}>{pair.factor}</Text>
            </View>
          </View>
        </View>
      ))}
      <Text style={s.tableNote}>{slide.footnote}</Text>
    </SlideBody>
  );
}

// ------------------------------------------------------------------- table

function DeckTable({ heads, rows, note }: { heads: string[]; rows: string[][]; note?: string }): ReactNode {
  return (
    <View>
      <View style={s.tableHead} wrap={false}>
        {heads.map((h, i) => (
          <Text key={i} style={[s.tableHeadCell, i === 0 ? { flex: 1.6 } : undefined]}>{h}</Text>
        ))}
      </View>
      {rows.map((row, ri) => (
        <View key={ri} style={s.tableRow} wrap={false}>
          {row.map((cell, ci) => (
            <Text
              key={ci}
              style={[
                s.tableCell,
                ci === 0 ? { flex: 1.6 } : undefined,
                cell.startsWith('$') ? [s.tableCellMono, s.tableCellRight] : undefined,
              ]}
            >
              {cell}
            </Text>
          ))}
        </View>
      ))}
      {note && <Text style={s.tableNote}>{note}</Text>}
    </View>
  );
}

// As many rows as fit above the takeaway go on a slide; the rest continue on
// the next. A row's height comes from its longest cell, estimated in lines.
const ROWS_H = 336;
const LAST_H = 285; // the last slide also carries the note and the takeaway
function tablePages(heads: string[], rows: string[][]): string[][][] {
  const share = CONTENT_W / (heads.length + 0.6);
  const height = (row: string[]) => 9 + 13 * Math.max(...row.map((c, i) => Math.ceil((c.length * 5.1) / (share * (i === 0 ? 1.6 : 1) - 8)) || 1));
  const pages: string[][][] = [[]];
  let used = 0;
  for (const row of rows) {
    const h = height(row);
    if (used + h > ROWS_H && pages[pages.length - 1].length) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(row);
    used += h;
  }
  const last = pages[pages.length - 1];
  if (used > LAST_H && last.length > 1) pages.push(last.splice(Math.ceil(last.length / 2)));
  return pages;
}

function TableSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'table' }> }): ReactNode {
  const pages = tablePages(slide.heads, slide.rows);
  return (
    <>
      {pages.map((rows, i) => (
        <SlideBody key={i} kicker={pages.length > 1 ? `${slide.kicker}, ${i + 1} of ${pages.length}` : slide.kicker} title={slide.title} takeaway={i === pages.length - 1 ? slide.takeaway : undefined}>
          <DeckTable heads={slide.heads} rows={rows} note={i === pages.length - 1 ? slide.note : undefined} />
        </SlideBody>
      ))}
    </>
  );
}

// --------------------------------------------------------------- stat-grid

function StatGridSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'stat-grid' }> }): ReactNode {
  const rows = [slide.stats.slice(0, 3), slide.stats.slice(3, 6)];
  return (
    <SlideBody kicker={slide.kicker} title={slide.title} takeaway={slide.takeaway}>
      {rows.map((row, ri) => (
        <View key={ri} style={s.statGridRow}>
          {row.map((stat: DeckStat, i) => (
            <View key={i} style={s.statGridCell}>
              <Text style={s.statGridN}>{stat.n}</Text>
              <Text style={s.statGridL}>{stat.l}</Text>
              {stat.sub && <Text style={s.statGridSub}>{stat.sub}</Text>}
            </View>
          ))}
        </View>
      ))}
      {slide.note && <Text style={s.tableNote}>{slide.note}</Text>}
    </SlideBody>
  );
}

// ------------------------------------------------------------------ matrix

const MATRIX_LABEL: Record<'yes' | 'partial' | 'no', string> = { yes: 'Yes', partial: 'Partial', no: '–' };
const MATRIX_COLOR: Record<'yes' | 'partial' | 'no', string> = { yes: BLUE, partial: DIM, no: FAINT };

function MatrixSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'matrix' }> }): ReactNode {
  return (
    <SlideBody kicker={slide.kicker} title={slide.title} takeaway={slide.takeaway}>
      <View style={s.tableHead} wrap={false}>
        <Text style={s.matrixLabelCell} />
        {slide.cols.map((c, i) => <Text key={i} style={s.matrixHeadCell}>{c}</Text>)}
      </View>
      {slide.rows.map((row, ri) => (
        <View key={ri} style={s.tableRow} wrap={false}>
          <Text style={s.matrixLabelCell}>{row.label}</Text>
          {row.cells.map((cell, ci) => (
            <Text key={ci} style={[s.matrixValCell, { color: MATRIX_COLOR[cell], fontWeight: cell === 'yes' ? 'bold' : 'normal' }]}>
              {MATRIX_LABEL[cell]}
            </Text>
          ))}
        </View>
      ))}
      <Text style={s.tableNote}>{slide.note}</Text>
    </SlideBody>
  );
}

// ------------------------------------------------------------------ bullets

function BulletsSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'bullets' }> }): ReactNode {
  // A short list gets larger type instead of an empty half page.
  const size = slide.bullets.length <= 4 && slide.bullets.reduce((n, b) => n + b.lead.length + (b.text?.length ?? 0), 0) < 900 ? 14 : 11;
  return (
    <SlideBody kicker={slide.kicker} title={slide.title} takeaway={slide.takeaway}>
      <View style={s.bulletsList}>
        {slide.bullets.map((b, i) => (
          <View key={i} style={s.bulletRow} wrap={false}>
            <View style={[s.bulletMark, { backgroundColor: accent().mark, marginTop: size * 0.75 - 3 }]} />
            <View style={{ flex: 1 }}>
              <Text style={[s.bulletCopy, { fontSize: size }]}>
                {b.href ? (
                  <Link src={b.href} style={[s.bulletLeadLink, { color: accent().text }]}>{b.lead}</Link>
                ) : (
                  <Text style={s.bulletLead}>{b.lead}</Text>
                )}
                {b.text ? ' ' : ''}
                {b.text}
              </Text>
              {b.meta && <Text style={s.bulletMeta}>{b.meta}</Text>}
            </View>
          </View>
        ))}
      </View>
    </SlideBody>
  );
}

// ---------------------------------------------------------- company

// Rows per column on the PDF company slide: five headlines or facts fit the
// clipped 296pt column at these sizes; the web stage shows six.
const PDF_ROWS = 5;

const co = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 10 },
  logo: { width: 40, height: 40 },
  mono: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  monoText: { fontWeight: 'bold', fontSize: 15 },
  kicker: { fontSize: 9, fontWeight: 'bold', color: BLUE },
  title: { fontSize: 24, fontWeight: 'bold', letterSpacing: -0.5, color: INK, lineHeight: 1.15 },
  meta: { fontSize: 9, color: DIM, marginTop: 1 },
  // Fixed-height, clipped: s.body is content-sized, so a flex: 1 child here
  // measures 0 tall and every row paints on one line (seen on the first
  // rendered deck). 296pt leaves room for the head, the sentence and the
  // takeaway on the 540pt page; the columns clip instead of spilling onto a
  // second page.
  body: { flexDirection: 'row', gap: 22, height: 296, overflow: 'hidden' },
  col: { flex: 1, overflow: 'hidden' },
  h: { fontSize: 10, fontWeight: 'bold', color: INK, marginTop: 8, marginBottom: 4 },
  hed: { fontSize: 10, color: INK, lineHeight: 1.3 },
  hedLink: { fontSize: 10, color: BLUE, textDecoration: 'none', lineHeight: 1.3 },
  itemMeta: { fontSize: 7.5, color: DIM, marginBottom: 5 },
  fact: { fontSize: 9.5, color: INK, lineHeight: 1.35, marginBottom: 3 },
  factMeta: { fontSize: 7.5, color: DIM },
  metric: { flexDirection: 'row', gap: 8, marginBottom: 3 },
  metricL: { fontSize: 9, color: DIM, flex: 1 },
  metricV: { fontSize: 9, fontWeight: 'bold', color: INK },
  metricD: { fontSize: 9, color: BLUE },
  empty: { fontSize: 9.5, color: DIM, fontStyle: 'italic' },
  sentence: { fontSize: 11, color: INK, lineHeight: 1.4, marginTop: 10 },
  sentenceLink: { color: BLUE, textDecoration: 'none' },
});

// Its own Page (not SlideBody): the head row carries the kicker and title
// beside the mark, so the frame's kicker/rule/title stack would print empty.
function CompanySlide({ slide }: { slide: Extract<DeckSlide, { kind: 'company' }> }): ReactNode {
  const mono = monogram(slide.title);
  return (
    <Page size={PAGE_SIZE} style={s.page}>
      <View style={s.body} wrap={false}>
      <View style={co.head} wrap={false}>
        {slide.logoDataUri ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image takes no alt; the mark is decorative
          <Image src={slide.logoDataUri} style={co.logo} />
        ) : (
          <View style={[co.mono, { backgroundColor: mono.bgHex }]}>
            <Text style={[co.monoText, { color: mono.fgHex }]}>{mono.initials}</Text>
          </View>
        )}
        <View>
          <Text style={co.kicker}>{slide.kicker}</Text>
          <Text style={co.title}>{slide.title}</Text>
          <Text style={co.meta}>{[slide.tier, slide.ticker, slide.domain].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      <View style={co.body}>
        <View style={co.col}>
          <Text style={co.h}>The day</Text>
          {slide.items.length === 0 && <Text style={co.empty}>No new items in the window.</Text>}
          {slide.items.slice(0, PDF_ROWS).map((it, i) => (
            <View key={i} wrap={false}>
              <Link src={it.url} style={co.hedLink}>{it.headline}</Link>
              <Text style={co.itemMeta}>{it.meta}</Text>
            </View>
          ))}
          {slide.filings.length > 0 && <Text style={co.h}>Filings</Text>}
          {slide.filings.map((f, i) => (
            <View key={`f${i}`} wrap={false}><Link src={f.url} style={co.hedLink}>{f.headline}</Link></View>
          ))}
        </View>
        <View style={co.col}>
          {slide.facts.length > 0 && <Text style={co.h}>Facts extracted</Text>}
          {slide.facts.slice(0, PDF_ROWS).map((f, i) => (
            <View key={i} wrap={false}>
              <Text style={co.fact}>{f.text}</Text>
              <Text style={co.factMeta}>{f.meta}</Text>
            </View>
          ))}
          {slide.metrics.length > 0 && <Text style={co.h}>Metrics</Text>}
          {slide.metrics.map((m, i) => (
            <View key={i} style={co.metric} wrap={false}>
              <Text style={co.metricL}>{m.label}</Text>
              <Text style={co.metricV}>{m.value}</Text>
              {m.delta ? <Text style={co.metricD}>{m.delta}</Text> : null}
            </View>
          ))}
        </View>
      </View>
      {slide.sentence && (
        <Text style={co.sentence}>
          {slide.sentence.map((seg, i) => seg.href
            ? <Link key={i} src={seg.href} style={co.sentenceLink}>{seg.text}</Link>
            : <Text key={i}>{seg.text}</Text>)}
        </Text>
      )}
      </View>
      {slide.takeaway ? (
        <View style={[s.takeawayAbsolute, { backgroundColor: accent().tint }]} wrap={false}>
          <Text style={[s.takeawayLabel, { color: accent().text }]}>Takeaway</Text>
          <Text style={s.takeawayText}>{slide.takeaway}</Text>
        </View>
      ) : null}
      <DeckFooter />
    </Page>
  );
}

// ---------------------------------------------------------- price-compare

function PriceCompareSlide({ slide }: { slide: Extract<DeckSlide, { kind: 'price-compare' }> }): ReactNode {
  // Fixed log10 domain shared with the live renderer ($500-$100k) so both
  // exports read as the same chart, not just the same numbers.
  const CAT_W = 150;
  const CHIP_W = 115;
  const GAP = 10;
  const BAR_W = CONTENT_W - CAT_W - CHIP_W - GAP * 2;
  const BAR_H = 5;
  const logMin = Math.log10(500);
  const logMax = Math.log10(100_000);
  const scaleX = (usd: number): number => {
    const v = Math.min(Math.max(usd, 500), 100_000);
    return ((Math.log10(v) - logMin) / (logMax - logMin)) * BAR_W;
  };
  const oursX = scaleX(slide.ours.usd);

  return (
    <SlideBody kicker={slide.kicker} title={slide.title} takeaway={slide.takeaway}>
      <View style={s.priceOursBox} wrap={false}>
        <Text style={s.priceOursN}>{usd0(slide.ours.usd)}</Text>
        <View>
          <Text style={s.priceOursLabel}>{slide.ours.label}</Text>
          <Text style={s.priceOursUnit}>{slide.ours.unit}</Text>
        </View>
      </View>

      {slide.items.map((item, i) => {
        const x1 = scaleX(item.lowUsd);
        const x2 = scaleX(item.highUsd);
        return (
          <View key={i} style={s.priceRow} wrap={false}>
            <View style={[s.priceCatCol, { width: CAT_W }]}>
              <Text style={s.priceCatLabel}>{item.label}</Text>
              <Text style={s.priceCatExample}>{item.example}</Text>
            </View>
            <View style={[s.priceRangeCol, { width: BAR_W }]}>
              <Text style={s.priceRangeN}>{`${usd0(item.lowUsd)}–${usd0(item.highUsd)}`}</Text>
              <Text style={s.priceRangeUnit}>{item.unit}</Text>
              <View style={s.priceBarWrap}>
                <Svg width={BAR_W} height={BAR_H}>
                  <Rect x={0} y={0} width={BAR_W} height={BAR_H} fill={LINE} />
                  <Rect x={x1} y={0} width={Math.max(3, x2 - x1)} height={BAR_H} fill={DIM} fillOpacity={0.55} />
                  <Rect x={Math.max(0, oursX - 1.5)} y={0} width={3} height={BAR_H} fill={BLUE} />
                </Svg>
              </View>
            </View>
            <View style={[s.priceChipCol, { width: CHIP_W }]}>
              <View style={s.priceChip}>
                <Text style={s.priceChipN}>{item.multiple}</Text>
                <Text style={s.priceChipCaption}>this system&apos;s annual cost</Text>
              </View>
            </View>
          </View>
        );
      })}

      <View style={s.priceSourcesBlock} wrap={false}>
        {slide.items.map((item, i) => (
          <Text key={i} style={s.priceSourceLine}>
            <Text style={s.priceSourceLabel}>{item.label}</Text>
            {`: ${item.source}`}
          </Text>
        ))}
        <Text style={[s.priceSourceLine, { marginTop: 2 }]}>{slide.footnote}</Text>
      </View>
    </SlideBody>
  );
}

// ------------------------------------------------------------------ deck

function SlideForKind({ slide }: { slide: DeckSlide }): ReactNode {
  switch (slide.kind) {
    case 'title': return <TitleSlide slide={slide} />;
    case 'bill': return <BillSlide slide={slide} />;
    case 'bar-table': return <BarTableSlide slide={slide} />;
    case 'forecast-chart': return <ForecastChartSlide slide={slide} />;
    case 'before-after': return <BeforeAfterSlide slide={slide} />;
    case 'table': return <TableSlide slide={slide} />;
    case 'stat-grid': return <StatGridSlide slide={slide} />;
    case 'divider': return <DividerSlide slide={slide} />;
    case 'matrix': return <MatrixSlide slide={slide} />;
    case 'bullets': return <BulletsSlide slide={slide} />;
    case 'company': return <CompanySlide slide={slide} />;
    case 'price-compare': return <PriceCompareSlide slide={slide} />;
    default: {
      const exhaustive: never = slide;
      throw new Error(`Unhandled deck slide kind: ${JSON.stringify(exhaustive)}`);
    }
  }
}

function CostDeckPdf({ deck, docTitle }: { deck: CostDeck; docTitle: string }): ReactNode {
  return (
    <Document title={docTitle} author="Halftone">
      {deck.slides.map((slide, i) => <SlideForKind key={i} slide={slide} />)}
    </Document>
  );
}

export function renderCostDeckPdf(
  deck: CostDeck,
  opts: { footerLabel?: string; docTitle?: string; tone?: DeckTone } = {}
): Promise<Buffer> {
  const run = renderChain.then(() => {
    currentFooterLabel = opts.footerLabel ?? 'Cost report';
    currentTone = opts.tone ?? 'blue';
    registerFonts();
    return renderToBuffer(
      <CostDeckPdf deck={deck} docTitle={opts.docTitle ?? 'Cost report, Halftone'} />
    );
  });
  renderChain = run.catch(() => {});
  return run;
}

export function costDeckPdfFilename(deck: CostDeck): string {
  return `cost-report-${deck.generatedOn}.pdf`;
}
