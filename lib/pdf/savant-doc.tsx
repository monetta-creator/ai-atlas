import { isBrandName } from '@/lib/brand';
import { renderToBuffer, StyleSheet } from '@react-pdf/renderer';
import {
  registerFonts, Html, PdfFooter, Callout, Disclaimer, Document, Page, View, Text, Link,
  INK, DIM, FAINT, LINE, s,
} from './shell';
import { NameMark, SavantArt, ScreenH } from './brand';
import { PINK, RED } from '../newsletters/art';
import { standings } from '../savant/mail';
import { tocFor, type SavedSavantIssue } from '../savant/types';
import { interleave, type FigureSection } from '../savant/figures-core';
import { PdfFigure } from './savant-figures';
import { allowlistForSavant } from '../savant/allowlist';
import { enforceCitations } from '../citations';
import { collectCitedSources, breakableUrl, displayUrl } from '../savant/sources-core';
import { dateLabel } from '../format';

// Savant's weekly PDF: a red cover in the publication's own lettering, with the
// same picture its email opens with (each judgment a slab standing on its
// sources), a contents page whose rows link to the section anchors, then one
// flowing Letter page carrying every section. An issue from before December
// 2026 has no judgments, so its cover carries the mark instead. The narrative
// is re-gated at render time with the same allowlist the pack was built
// against, belt and braces.

const FIGURES = { main: RED, soft: PINK };
const UP = '#2e7d32';
const DOWN = '#c62828';

const p = StyleSheet.create({
  page: {
    paddingTop: 40, paddingHorizontal: 44, paddingBottom: 48,
    fontFamily: 'Schibsted', fontSize: 9.5, color: INK, lineHeight: 1.45,
  },
  cover: { backgroundColor: RED, paddingTop: 52, paddingHorizontal: 52, fontFamily: 'Schibsted', color: '#ffffff' },
  coverArt: { position: 'absolute', left: 0, bottom: 0 },
  coverMark: { position: 'absolute', left: 52, bottom: 52 },
  coverIssue: { fontSize: 12, fontWeight: 'bold', marginTop: 14 },
  coverTitle: { fontSize: 31, fontWeight: 'bold', lineHeight: 1.13, letterSpacing: -0.7, marginTop: 44, maxWidth: 480 },
  coverHypo: { fontSize: 12.5, lineHeight: 1.5, marginTop: 14, maxWidth: 440 },
  coverFacts: { fontSize: 9.5, lineHeight: 1.6, marginTop: 14, maxWidth: 440 },
  tocPage: { paddingTop: 60, paddingHorizontal: 64, paddingBottom: 44, fontFamily: 'Schibsted', color: INK },
  tocHead: { fontSize: 26, fontWeight: 'bold', letterSpacing: -0.5, lineHeight: 1.2, marginBottom: 4 },
  tocSub: { fontSize: 9.5, color: DIM, marginBottom: 14 },
  tocRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 5.5, borderBottomWidth: 0.5, borderBottomColor: LINE },
  tocN: { width: 30, fontSize: 12, fontWeight: 'bold', color: RED },
  tocTitle: { fontSize: 12, fontWeight: 'bold', color: INK },
  tocDetail: { fontSize: 9, color: DIM, lineHeight: 1.4, marginTop: 1 },
  tocNote: { position: 'absolute', left: 64, right: 64, bottom: 40, fontSize: 8.5, color: DIM, lineHeight: 1.55 },
  summaryItem: { flexDirection: 'row', marginBottom: 7 },
  summaryN: { width: 18, fontWeight: 'bold', color: RED },
  summaryText: { flex: 1 },
  leadTitle: { fontSize: 19, fontWeight: 'bold', lineHeight: 1.2, letterSpacing: -0.3, marginBottom: 8 },
  hypoStatement: { fontWeight: 'bold', fontSize: 10 },
  hypoDirection: { fontSize: 9, fontWeight: 'bold' },
  hypoRow: { marginBottom: 10, paddingBottom: 8, borderBottomWidth: 0.5, borderBottomColor: LINE },
  sourcesCol: { width: '50%', paddingRight: 14, marginBottom: 7, flexDirection: 'row' },
  sourcesN: { width: 18, fontSize: 7.5, fontWeight: 'bold', color: RED },
  sourcesLabel: { fontSize: 7.5, lineHeight: 1.3, color: INK, textDecoration: 'none' },
  sourcesUrl: { fontSize: 6, lineHeight: 1.3, color: FAINT, marginTop: 1.5, textDecoration: 'none' },
});

const direction = (d: string) => (d === 'strengthened' ? UP : d === 'weakened' ? DOWN : DIM);

const PAGE_W = 612;

function longDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export async function renderSavantPdf(saved: SavedSavantIssue, origin: string): Promise<Buffer> {
  registerFonts();
  const { pack, narrative } = saved;
  const allow = allowlistForSavant(pack, narrative);
  const dateLine = `Issue No. ${pack.issueNumber}, week ending ${longDate(pack.weekEnd)}`;
  const judgments = narrative.story ? standings(narrative.story) : [];

  const gate = (html: string | null) => enforceCitations(html, allow).html;
  const figures = narrative.figures ?? [];
  const sectionOrder: string[] = ['lead', ...narrative.departments.map((d) => d.key)];
  const numbered = [...figures].sort((a, b) => sectionOrder.indexOf(a.section) - sectionOrder.indexOf(b.section) || a.after - b.after);
  const figureNumber = (id: string) => numbered.findIndex((f) => f.id === id) + 1;
  // A section's html with its figures between the blocks (the web view's Illustrated).
  const illustrated = (html: string | null, section: FigureSection) => {
    const own = figures.filter((f) => f.section === section);
    if (!own.length) return <Html html={gate(html) ?? ''} origin={origin} link={RED} />;
    return interleave(gate(html), own).map((piece, i) => (
      'figure' in piece
        ? <PdfFigure key={piece.figure.id} figure={piece.figure} index={figureNumber(piece.figure.id)} origin={origin} accent={FIGURES} />
        : <Html key={i} html={piece.html} origin={origin} link={RED} />
    ));
  };
  // Appendix B lists what the issue actually cites, in reading order (not the
  // whole allow-list); the cover's source count counts the same list.
  const cited = collectCitedSources(narrative, allow.hrefs);
  const sourceCount = cited.length;
  const absolute = (href: string) => (href.startsWith('/') ? `${origin}${href}` : href);
  const deptDetail = new Map(narrative.departments.map((d) => [d.key, d.html] as const));
  const firstSentence = (html: string | null | undefined): string | undefined => {
    if (!html) return undefined;
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return undefined;
    const m = text.match(/^.{20,150}?[.!?](?=\s|$)/);
    if (m) return m[0].trim();
    const cut = text.slice(0, 140);
    return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).trim()}...`;
  };
  const tocTitle = (key: string): string => tocFor(narrative, 'pdf').find((t) => t.key === key)?.title ?? key;
  const tocDetail: Record<string, string | undefined> = {
    summary: narrative.version === 2 ? `${narrative.summary.length} judgments, each with its likelihood and confidence` : `${narrative.summary.length} points, each linked to its record`,
    lead: narrative.lead.title,
    hypotheses: narrative.hypotheses.fresh
      ? `New this week: ${narrative.hypotheses.fresh.statement}`
      : `${narrative.hypotheses.readings.length} standing hypotheses revisited`,
    'appendix-a': 'The Monday plan, the daily diary, every query the desk ran, and what the editor cut',
    'appendix-b': `${sourceCount} public links, grouped by host`,
    editor: narrative.editor ? `Signed by ${narrative.editor.name}` : undefined,
  };
  for (const [key, html] of deptDetail) if (!(key in tocDetail)) tocDetail[key] = firstSentence(html);

  return renderToBuffer(
    <Document title={`Savant, week ending ${dateLabel(pack.weekEnd)}`} author="Halftone">
      <Page size="LETTER" style={p.cover}>
        {judgments.length > 1
          ? <View style={p.coverArt}><SavantArt judgments={judgments} box={{ w: PAGE_W, h: 300, top: 24 }} /></View>
          : <View style={p.coverMark}><ScreenH size={230} color={PINK} /></View>}
        <NameMark name="savant" size={92} color="#ffffff" />
        <Text style={p.coverIssue}>{dateLine}</Text>
        <Text style={p.coverTitle}>{narrative.lead.title}</Text>
        {narrative.hypotheses.fresh && (
          <Text style={p.coverHypo}>{`The question this week: ${narrative.hypotheses.fresh.statement}`}</Text>
        )}
        <Text style={p.coverFacts}>{`${sourceCount} sources cited, ${pack.numbers.itemsRead.toLocaleString('en-US')} items read. For access-key holders.`}</Text>
      </Page>

      <Page size="LETTER" style={p.tocPage}>
        <Text style={p.tocHead}>Contents</Text>
        <Text style={p.tocSub}>{dateLine}</Text>
        {tocFor(narrative, 'pdf').map((entry, i) => (
          <Link key={entry.key} src={`#${entry.key}`} style={{ textDecoration: 'none', color: INK }}>
            <View style={p.tocRow} wrap={false}>
              <Text style={p.tocN}>{String(i + 1)}</Text>
              <View style={{ flex: 1 }}>
                <Text style={p.tocTitle}>{entry.title}</Text>
                {tocDetail[entry.key] && <Text style={p.tocDetail}>{tocDetail[entry.key]}</Text>}
              </View>
            </View>
          </Link>
        ))}
        <Text style={p.tocNote}>
          {judgments.length > 1 && 'On the cover: each slab is one of this issue’s judgments, standing on its sources. Higher is more likely, thicker is surer, and a wider leg is a stronger source. '}
          {`Written by Savant (${narrative.models.writer}) and reviewed by ${narrative.editor?.name ?? 'the editor'} (${narrative.models.editor}), with no human in the loop. Every figure links to a public record or a stored Halftone record.`}
        </Text>
      </Page>

      <Page size="LETTER" style={p.page}>
        <Text id="summary" style={s.sectionHead} minPresenceAhead={70}>{tocTitle('summary')}</Text>
        {narrative.summary.map((html, i) => (
          <View key={i} style={p.summaryItem}>
            <Text style={p.summaryN}>{`${i + 1}.`}</Text>
            <View style={p.summaryText}><Html html={gate(html) ?? ''} origin={origin} link={RED} /></View>
          </View>
        ))}

        <Text id="lead" style={s.sectionHead} minPresenceAhead={70}>{tocTitle('lead')}</Text>
        <Text style={p.leadTitle}>{narrative.lead.title}</Text>
        {illustrated(narrative.lead.html, 'lead')}

        <Text id="hypotheses" style={s.sectionHead} minPresenceAhead={70}>Savant&apos;s hypotheses</Text>
        {narrative.hypotheses.fresh && (
          <Callout tint="#fdebef">
            <Text style={p.hypoStatement}>{narrative.hypotheses.fresh.statement}</Text>
            <Html html={gate(narrative.hypotheses.fresh.html) ?? ''} origin={origin} link={RED} />
          </Callout>
        )}
        {narrative.hypotheses.readings.map((r) => (
          <View key={r.id} style={p.hypoRow} wrap={false}>
            <Text>
              <Text style={p.hypoStatement}>{r.statement}</Text>
              <Text style={[p.hypoDirection, { color: direction(r.direction) }]}>{`  ${r.direction[0].toUpperCase()}${r.direction.slice(1)}`}</Text>
            </Text>
            <Html html={gate(r.html) ?? ''} origin={origin} link={RED} />
            {r.verdict && <Text style={s.small}>{`Verdict: ${r.verdict}`}</Text>}
          </View>
        ))}

        {narrative.departments.map((d) => (
          <View key={d.key}>
            <Text id={d.key} style={s.sectionHead} minPresenceAhead={70}>{d.title}</Text>
            {illustrated(d.html, d.key)}
          </View>
        ))}

        <Text id="appendix-a" style={s.sectionHead} minPresenceAhead={70}>Appendix A: how this issue was researched</Text>
        {pack.plan && (
          <View wrap={false} style={{ marginBottom: 8 }}>
            <Text style={[s.small, s.bold]}>{pack.plan.target ?? pack.plan.topic}</Text>
            {pack.plan.key_question && <Text style={s.small}>{`Key question: ${pack.plan.key_question}`}</Text>}
            <Text style={s.small}>{pack.plan.why}</Text>
            <Text style={s.small}>{`Hypothesis: ${pack.plan.hypothesis.statement}`}</Text>
          </View>
        )}
        {pack.notebook.notes.map((n) => (
          <View key={n.day} style={s.row} wrap={false}>
            <Text style={[s.small, { width: 70 }]}>{dateLabel(n.day) ?? n.day}</Text>
            <Text style={[s.small, { flex: 1 }]}>{n.text}</Text>
          </View>
        ))}
        {narrative.research.queries.length > 0 && (
          <View>
            <View style={s.rowHead}>
              <Text style={[s.cellHead, { width: 30 }]}>Rd</Text>
              <Text style={[s.cellHead, { width: 60 }]}>Tool</Text>
              <Text style={[s.cellHead, { flex: 1 }]}>Query</Text>
              {narrative.version !== 2 && <Text style={[s.cellHead, { width: 40 }]}>Hits</Text>}
            </View>
            {narrative.research.queries.map((q, i) => (
              <View key={i} style={s.row} wrap={false}>
                <Text style={[s.small, { width: 30 }]}>{q.round}</Text>
                <Text style={[s.small, { width: 60 }]}>{q.tool.replace('search_atlas', 'search').replace(/_/g, ' ')}</Text>
                <Text style={[s.small, { flex: 1 }]}>{q.query}</Text>
                {narrative.version !== 2 && <Text style={[s.small, { width: 40 }]}>{q.results}</Text>}
              </View>
            ))}
          </View>
        )}
        {narrative.dropped.length > 0 && (
          <View style={{ marginTop: 6 }}>
            <Text style={[s.small, s.bold]}>Removed by the citation gate</Text>
            {narrative.dropped.map((d, i) => <Text key={i} style={s.small}>{`• ${d}`}</Text>)}
          </View>
        )}

        <Text id="appendix-b" style={s.sectionHead} minPresenceAhead={70}>Appendix B: sources</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cited.map((src, i) => (
            <View key={src.href} style={p.sourcesCol} wrap={false}>
              <Text style={p.sourcesN}>{String(i + 1)}</Text>
              <View style={{ flex: 1 }}>
                <Link src={absolute(src.href)} style={p.sourcesLabel}>{src.label.includes(' ') ? src.label : breakableUrl(src.label)}</Link>
                <Link src={absolute(src.href)} style={p.sourcesUrl}>
                  {breakableUrl(isBrandName(src.host) ? `Halftone · ${src.href}` : displayUrl(src.href))}
                </Link>
              </View>
            </View>
          ))}
        </View>
        <Text style={s.small}>
          Every link above resolves to a public record or a stored Halftone record. Savant reads no private data.
        </Text>

        {narrative.editor && (
          <View wrap={false} style={{ marginTop: 10 }}>
            <Text id="editor" style={s.sectionHead} minPresenceAhead={70}>Editor&apos;s note</Text>
            <Text style={s.note}>{narrative.editor.note}</Text>
            <Text style={s.small}>{`Signed, ${narrative.editor.name}`}</Text>
          </View>
        )}

        <Disclaimer generatedAt={saved.generated_at} />
        <PdfFooter inset={44} label={`Savant · Week ending ${dateLabel(pack.weekEnd)} · Halftone`} />
      </Page>
    </Document>
  );
}

export function savantPdfFilename(week: string): string {
  return `savant-${week}.pdf`;
}
