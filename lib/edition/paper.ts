import { parse, NodeType } from 'node-html-parser';
import type { HTMLElement as ParsedElement, Node as ParsedNode } from 'node-html-parser';
import { enforceCitations } from '../citations.ts';
import { dateLabel } from '../format.ts';
import { fmtChange } from './markets.ts';
import { allowlistForEdition, deDash } from './pure.ts';
import { balanceColumns, cleanBlindSpots, groupByDesk } from './desks.ts';
import { groupReadsByTag } from './builders-core.ts';
import { longDay } from '../newsletters/layout.ts';
import type { MarketLine } from '../newsletters/art.ts';
import type { SavedEdition, EditionThing, EditionBuilderRead, EditionRelease } from './types';

// The Daily Edition's newspaper PDF, data half (2026-09-26). buildEditionPaper
// turns a SavedEdition into a flat, print-ready view model that
// lib/pdf/edition-paper.tsx lays out on US Letter: masthead with the online
// link, almanac row, the front (lead + secondary items), The industry strip,
// the column in two balanced text columns, Things happen by desk in three
// balanced columns, research, Hacker News, sources, blind spots. Pure and
// DB-free (explicit .ts imports) so scripts/test-edition-paper.mjs loads it
// under plain Node. The 16:9 deck (./deck.ts) is the secondary format.

export interface PaperBrief {
  headline: string;
  href: string;             // absolute: the in-app record when one exists, else the source
  domain: string;
  tier: number | null;
  inAtlas: boolean;
}

export interface PaperFront {
  headline: string;
  why: string;
  numbers: string | null;
  coverage: string;         // '' when a single plain outlet
  href: string;             // absolute
  label: string;
}

export interface PaperDesk {
  label: string;
  items: PaperBrief[];
}

export interface PaperBuilderRead {
  title: string;
  href: string;              // absolute: url ?? hnUrl
  line: string | null;
  meta: string;
}

export interface PaperBuilderGroup {
  label: string;
  items: PaperBuilderRead[];
}

export interface PaperBuilderRelease {
  productName: string;
  productHref: string;       // absolute
  title: string;
  href: string | null;       // absolute
  meta: string;
}

export interface PaperBuilders {
  groups: PaperBuilderGroup[];
  releases: PaperBuilderRelease[];
}

export interface PaperResearch {
  title: string;
  href: string;
  dek: string | null;
  marks: 0 | 1 | 2 | 3;
  kicker: string;
  contradicts: boolean;
}

export interface PaperModel {
  day: string;
  masthead: { dateline: string; dateLabel: string; issue: string; onlineUrl: string; art: { rows: MarketLine[]; stories: number; front: number } };
  numbers: { n: number; label: string }[];
  markets: { label: string; price: string; change: string; dir: 'up' | 'down' | 'flat' }[];
  lead: PaperFront | null;
  secondary: PaperFront[];
  industry: PaperBrief[];
  column: { title: string; halves: [string, string] } | null;
  thingsCount: number;
  deskColumns: PaperDesk[][];      // columns of desk blocks, balanced by item count
  researchHead: string;
  research: PaperResearch[];
  hn: { title: string; href: string; meta: string }[];
  builders: PaperBuilders | null;
  sourcesHead: string;
  sourcesLine: string;             // "domain 12 · domain 9 · ..."
  blindSpots: { headline: string; href: string | null }[];
  footer: string;
}

// ---------------------------------------------------------------- helpers

const absolute = (origin: string, href: string): string => (href.startsWith('/') ? origin + href : href);

const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 3).trimEnd()}...`);

const isElement = (n: ParsedNode): n is ParsedElement => n.nodeType === NodeType.ELEMENT_NODE;

function brief(origin: string, t: EditionThing): PaperBrief {
  const href = t.href ?? t.url;
  return {
    headline: deDash(t.headline),
    href: absolute(origin, href),
    domain: t.domain,
    tier: t.tier,
    inAtlas: href.startsWith('/'),
  };
}

// Split the gated column HTML into two halves of roughly equal text length,
// at top-level block boundaries. <code> is unwrapped first: the column is
// model markdown, and a backticked name is not code here. One block yields a
// second half that is empty; the renderer then prints a single column.
export function splitColumnHtml(html: string): [string, string] {
  const root = parse(html);
  for (const code of root.querySelectorAll('code')) code.replaceWith(code.innerHTML);
  const blocks = root.childNodes.filter((n) => (isElement(n) ? true : n.text.trim().length > 0));
  const lengths = blocks.map((b) => b.text.replace(/\s+/g, ' ').trim().length);
  // The cut that leaves the two halves closest in length, never right after a
  // heading and never with an empty right half.
  const heading = (n: ParsedNode) => isElement(n) && (/^h\d$/i.test(n.tagName ?? '') || (n.querySelector('strong')?.text.trim() === n.text.trim() && n.text.trim().length < 120));
  const total = lengths.reduce((a, b) => a + b, 0);
  let cut = blocks.length;
  let best = Infinity;
  let acc = 0;
  for (let i = 0; i < blocks.length - 1; i += 1) {
    acc += lengths[i];
    const gap = Math.abs(total - 2 * acc);
    if (gap < best && !heading(blocks[i])) { best = gap; cut = i + 1; }
  }
  if (cut >= blocks.length && blocks.length > 1) cut = blocks.length - 1;
  const ser = (ns: ParsedNode[]) => ns.map((n) => n.toString()).join('');
  return [ser(blocks.slice(0, cut)), ser(blocks.slice(cut))];
}

// What builders are reading: HN reads carry a base "HN · N points · M
// comments" meta plus a flag chip per set boolean, in showHn/repo/debate/
// catalogHref order; a release's meta is "kind · date label".
function builderReadItem(origin: string, r: EditionBuilderRead): PaperBuilderRead {
  const parts = [`HN · ${r.points} points · ${r.comments} comments`];
  if (r.showHn) parts.push('Show HN');
  if (r.repo) parts.push('repo');
  if (r.debate) parts.push('debate');
  if (r.catalogHref) parts.push('in the catalog');
  return {
    title: deDash(r.title),
    href: absolute(origin, r.url ?? r.hnUrl),
    line: r.line ? deDash(r.line) : null,
    meta: parts.join(' · '),
  };
}

function builderReleaseItem(origin: string, rel: EditionRelease): PaperBuilderRelease {
  return {
    productName: deDash(rel.productName),
    productHref: absolute(origin, rel.productHref),
    title: deDash(rel.title),
    href: rel.url ? absolute(origin, rel.url) : null,
    meta: `${rel.kind} · ${dateLabel(rel.date) ?? rel.date}`,
  };
}

// ---------------------------------------------------------------- builder

export function buildEditionPaper(edition: SavedEdition, origin: string): PaperModel {
  const { pack, narrative } = edition;
  const allow = allowlistForEdition(pack);
  const day = pack.day;
  const dayLabel = dateLabel(day) ?? day;

  const front: PaperFront[] = narrative.front.map((f) => ({
    headline: deDash(f.headline),
    why: deDash(f.why),
    numbers: f.numbers ? deDash(f.numbers) : null,
    coverage: f.coverage === '1 outlet' ? '' : deDash(f.coverage ?? ''),
    href: absolute(origin, f.goDeeperHref),
    label: f.goDeeperLabel,
  }));

  const numbers = [
    { n: pack.numbers.itemsRead, l: 'Items read' },
    { n: pack.numbers.outlets, l: 'Outlets' },
    { n: pack.numbers.signalsPublished, l: 'Signals' },
    { n: pack.numbers.papersKept, l: 'Papers' },
    ...(pack.numbers.newTools > 0 ? [{ n: pack.numbers.newTools, l: 'New tools' }] : []),
    { n: pack.numbers.clusters, l: 'AI stories' },
  ].map((c) => ({ n: c.n, label: c.l }));

  const markets = (pack.markets?.rows ?? []).map((m) => ({
    label: m.label,
    price: m.price.toFixed(m.price >= 100 ? 0 : 2),
    change: fmtChange(m.changePct),
    dir: (m.changePct > 0 ? 'up' : m.changePct < 0 ? 'down' : 'flat') as 'up' | 'down' | 'flat',
  }));

  const gated = enforceCitations(narrative.column.html, allow);
  const columnHtml = gated.html ?? '';
  const column = columnHtml.trim()
    ? { title: deDash(narrative.column.title), halves: splitColumnHtml(columnHtml) }
    : null;

  const things = pack.thingsHappen;
  const desks = groupByDesk(things).map((g) => ({ label: g.label, items: g.items.map((t) => brief(origin, t)) }));
  // A desk longer than 12 briefs splits into two blocks so no wrap={false}
  // block outgrows a page (react-pdf clips silently past that).
  const blocks: PaperDesk[] = [];
  for (const d of desks) {
    if (d.items.length <= 12) blocks.push(d);
    else for (let i = 0; i < d.items.length; i += 12) blocks.push({ label: i === 0 ? d.label : `${d.label} (cont.)`, items: d.items.slice(i, i + 12) });
  }
  const deskColumns = balanceColumns(blocks, 3, (b) => 1.5 + b.items.length);

  const research: PaperResearch[] = pack.papers.map((p) => {
    const dekSource = p.finding ?? p.whoCares;
    return {
      title: deDash(p.title),
      href: absolute(origin, p.href),
      dek: dekSource ? clip(deDash(dekSource), 220) : null,
      marks: p.weight?.marks ?? 0,
      // Stored as capitals ('BEARS ON 2'); print sets each part as a phrase.
      kicker: (p.weight?.kicker ?? '').split(' · ').map((k) => k.charAt(0) + k.slice(1).toLowerCase()).join(' · '),
      contradicts: p.weight?.contradicts ?? false,
    };
  });
  const researchHead =
    pack.numbers.papersKept > research.length
      ? `Research: the top ${research.length} of ${pack.numbers.papersKept} papers analyzed`
      : 'Research';

  const hn = (pack.hn ?? []).map((h) => ({
    title: deDash(h.title),
    href: h.url ?? h.hnUrl,
    meta: `${h.points} points · ${h.comments} comments`,
  }));

  const builders: PaperBuilders | null = pack.builders
    ? {
        groups: groupReadsByTag(pack.builders.reads).map((g) => ({
          label: g.label,
          items: g.items.map((r) => builderReadItem(origin, r)),
        })),
        releases: pack.builders.releases.map((rel) => builderReleaseItem(origin, rel)),
      }
    : null;

  const sourcesLine = pack.sources.map((src) => `${src.domain} ${src.count}`).join(' · ');
  const sourcesHead = `Sources: ${pack.numbers.outlets} outlets, ${pack.numbers.itemsRead.toLocaleString('en-US')} items`;

  const blindSpots = cleanBlindSpots(pack.blindSpots.map((b) => ({ headline: b.headline, url: b.url, covered: false }))).map(
    (b) => ({ headline: deDash(b.headline), href: b.url })
  );

  const footer =
    `Generated ${dateLabel(pack.generatedAt) ?? pack.generatedAt.slice(0, 10)} from ${pack.numbers.itemsRead} items the ` +
    `engines stored; every link resolves to a stored record or its source.` +
    (pack.markets ? ` Market prices as of ${new Date(pack.markets.asOf).toISOString().slice(11, 16)} UTC, unofficial feed.` : '');

  return {
    day,
    masthead: {
      dateline: longDay(day),
      dateLabel: dayLabel,
      issue: `No. ${pack.issueNumber}`,
      onlineUrl: `${origin}/blotter/${day}`,
      art: { rows: pack.markets?.rows ?? [], stories: pack.numbers.itemsRead, front: narrative.front.length },
    },
    numbers,
    markets,
    lead: front[0] ?? null,
    secondary: front.slice(1),
    industry: (pack.industry ?? []).map((t) => brief(origin, t)),
    column,
    thingsCount: things.length,
    deskColumns,
    researchHead,
    research,
    hn,
    builders,
    sourcesHead,
    sourcesLine,
    blindSpots,
    footer,
  };
}

export function editionPaperFilename(day: string): string {
  return `halftone-edition-${day}.pdf`;
}
