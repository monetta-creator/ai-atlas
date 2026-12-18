// Savant 2's story checks (2026-12-06), pure: validate what the writer
// returned against the evidence file, cap exhibits to the steering's
// appetite, flatten the story to HTML for the PDF and email, and run the
// deterministic standards checks the editor sees. Plain-Node loadable.
//
// The rules that keep it honest: a source is cited only if the research
// found or read it (the dossier); a number in an exhibit must appear in the
// evidence file; an excerpt must be a passage the research actually quoted;
// a link goes only to a dossier source or an Atlas page on the allow-list.

import {
  CITE_RE, LIKELIHOOD_SCALE, citationOrder,
  type Block, type Confidence, type Exhibit, type Judgment, type Likelihood, type SavantStory, type StorySource,
} from './story-types';
import { dossierNumbers, normUrl, numberTokens, type Dossier } from './dossier-core';
import { METRIC_DEFS } from './metric-codes';

export type Visual = 'light' | 'rich' | 'max';
export const EXHIBIT_CAP: Record<Visual, number> = { light: 3, rich: 6, max: 10 };

// A model sometimes double-escapes quotes inside a tool input (a literal \").
const unescape = (s: string) => s.replace(/\\(["'])/g, '$1');
const clip = (s: unknown, n: number): string => unescape(String(s ?? '')).replace(/[ \t]+/g, ' ').trim().slice(0, n);
export const deDash = (s: string) => s.replace(/\s*—\s*/g, ', ').replace(/\s+–\s+/g, ', ');
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
// Clip at a word boundary with an ellipsis (a question cut mid-word reads as a bug).
const clipWords = (s: unknown, n: number): string => { const t = clip(s, 10_000); if (t.length <= n) return t; const cut = t.slice(0, n); return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), n * 0.6)).replace(/[,;:]$/, '')}…`; };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'section';
const norm = (s: string) => s.toLowerCase().replace(/[“”"‘’'`]/g, '').replace(/\s+/g, ' ').trim();

const LIKELIHOOD_ALIASES: [RegExp, Likelihood][] = [
  [/almost no|remote/, 'almost no chance'],
  [/very unlikely|highly unlikely|improbable/, 'very unlikely'],
  [/unlikely|probably not/, 'unlikely'],
  [/even|toss|50/, 'roughly even chance'],
  [/almost certain|virtually certain|nearly certain/, 'almost certain'],
  [/very likely|highly likely|highly probable/, 'very likely'],
  [/likely|probabl/, 'likely'],
];
export function normLikelihood(v: unknown): Likelihood {
  const s = String(v ?? '').toLowerCase().trim();
  const exact = LIKELIHOOD_SCALE.find((x) => x.word === s);
  if (exact) return exact.word;
  for (const [re, w] of LIKELIHOOD_ALIASES) if (re.test(s)) return w;
  return 'roughly even chance';
}
// The standards editor can rewrite a judgment's sentence but not its label, so
// a correction arrives inside the sentence ("Likely, low confidence: ...").
// Those words win: they are the later decision. They move to the label and
// leave the sentence (issue No. 12 printed one label over the other).
const OWN_WORDS = /^\s*(almost no chance|very unlikely|unlikely|roughly even chance|very likely|likely|almost certain),?\s+(?:with\s+|and\s+)?(low|moderate|high)\s+confidence\s*[:.,]\s*/i;
export function settleJudgment<T extends { text: string; likelihood: Likelihood; confidence: Confidence }>(j: T): T {
  const m = OWN_WORDS.exec(j.text);
  if (!m) return j;
  const text = j.text.slice(m[0].length);
  return { ...j, text: text ? text[0].toUpperCase() + text.slice(1) : j.text, likelihood: normLikelihood(m[1]), confidence: m[2].toLowerCase() as Confidence };
}

export function normConfidence(v: unknown): Confidence {
  const s = String(v ?? '').toLowerCase();
  return s.startsWith('h') ? 'high' : s.startsWith('l') ? 'low' : 'moderate';
}

export interface StoryContext {
  dossier: Dossier;
  allowHrefs: Set<string>;     // Atlas pages a link may point to
  visual: Visual;
}

// Clean one markdown field: no em dashes, cites only to dossier ids, links
// only to dossier urls or allowed Atlas pages, no raw HTML.
export function cleanMd(md: unknown, ctx: StoryContext): string {
  const ids = new Set(ctx.dossier.sources.map((s) => s.id));
  const urls = new Set(ctx.dossier.sources.map((s) => normUrl(s.url)));
  let s = deDash(unescape(String(md ?? ''))).replace(/<[^>]{1,200}>/g, '').trim();
  s = s.replace(CITE_RE, (m, id: string) => (ids.has(id) ? m : ''));
  s = s.replace(/\[\^([^\]]*)\]/g, (m, id: string) => (ids.has(id) ? m : ''));   // malformed cites
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, href: string) =>
    ctx.allowHrefs.has(href) || urls.has(normUrl(href)) ? `[${text}](${href})` : text);
  return s.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([.,;:])/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
}

function supportedNumber(value: string, known: Set<string>): boolean {
  const toks = numberTokens(value);
  return toks.length > 0 && toks.every((t) => known.has(t) || known.has(String(Number(t))));
}

function passageSupported(text: string, d: Dossier, sourceId: string): boolean {
  const t = norm(text).replace(/…|\.\.\./g, '');
  if (t.length < 12) return false;
  const pool = [
    ...d.sources.filter((s) => s.id === sourceId).map((s) => s.quote ?? ''),
    ...d.evidence.filter((e) => e.source === sourceId).map((e) => e.text),
  ].map(norm);
  // The whole passage, or each sentence-sized piece, must be in what the research quoted.
  const pieces = t.split(/(?<=[.;:])\s+/).filter((p) => p.length > 10);
  return pool.some((p) => p.includes(t)) || (pieces.length > 0 && pieces.every((pc) => pool.some((p) => p.includes(pc))));
}

const ARR = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]).filter((x) => x && typeof x === 'object') : []);
const NODE_GROUPS = ['company', 'lab', 'regulator', 'investor', 'person', 'product', 'other'] as const;
const METRIC_CODES = new Set(METRIC_DEFS.map((m) => m.code));

function validateExhibit(raw: Record<string, unknown>, ctx: StoryContext, known: Set<string>, dropped: string[]): Exhibit | null {
  const d = ctx.dossier;
  const ids = new Set(d.sources.map((s) => s.id));
  const src = (v: unknown) => { const s = clip(v, 8); return ids.has(s) ? s : ''; };
  const base = {
    id: clip(raw.id, 12),
    title: deDash(clip(raw.title, 140)),
    caption: deDash(clip(raw.caption, 400)),
    sources: (Array.isArray(raw.sources) ? raw.sources : []).map(src).filter(Boolean),
  };
  const kind = String(raw.kind ?? '');
  const why = (r: string) => { dropped.push(`exhibit ${base.id} (${kind}) dropped: ${r}`); return null; };
  if (!base.id || !base.title) return why('no id or title');
  switch (kind) {
    case 'keynumbers': {
      const items = ARR(raw.items).slice(0, 4).map((i) => ({ value: clip(i.value, 18), label: deDash(clip(i.label, 90)), source: src(i.source) }))
        .filter((i) => i.value && i.label && i.source && supportedNumber(i.value, known));
      return items.length ? { ...base, kind, items } : why('no figure traced to the evidence');
    }
    case 'bars': {
      const items = ARR(raw.items).slice(0, 12).map((i) => ({ label: deDash(clip(i.label, 48)), value: Number(i.value), source: src(i.source), highlight: Boolean(i.highlight) }))
        .filter((i) => i.label && Number.isFinite(i.value) && i.source && supportedNumber(String(i.value), known));
      const measure = deDash(clip(raw.measure, 80));
      return items.length >= 2 && measure ? { ...base, kind, measure, unit: clip(raw.unit, 24), items } : why('fewer than two traced values or no measure');
    }
    case 'timeline': {
      const events = ARR(raw.events).slice(0, 16).map((e) => ({ date: clip(e.date, 10), title: deDash(clip(e.title, 100)), detail: e.detail ? deDash(clip(e.detail, 260)) : undefined, source: src(e.source) || undefined }))
        .filter((e) => /^\d{4}(-\d{2}(-\d{2})?)?$/.test(e.date) && e.title)
        .sort((a, b) => a.date.localeCompare(b.date));
      return events.length >= 2 ? { ...base, kind, events } : why('fewer than two dated events');
    }
    case 'ach': {
      const hypotheses = ARR(raw.hypotheses).slice(0, 4).map((h, i) => ({ id: clip(h.id, 6) || `h${i + 1}`, label: deDash(clip(h.label, 140)) })).filter((h) => h.label);
      const evidence = ARR(raw.evidence).slice(0, 10).map((e, i) => ({ id: clip(e.id, 6) || `e${i + 1}`, text: deDash(clip(e.text, 200)), source: src(e.source) })).filter((e) => e.text && e.source);
      if (hypotheses.length < 2 || evidence.length < 2) return why('needs two explanations and two sourced pieces of evidence');
      const hs = new Set(hypotheses.map((h) => h.id)); const es = new Set(evidence.map((e) => e.id));
      const cells = ARR(raw.cells).map((c) => ({ h: clip(c.h, 6), e: clip(c.e, 6), fit: Math.max(-2, Math.min(2, Math.round(Number(c.fit) || 0))) as -2 | -1 | 0 | 1 | 2 }))
        .filter((c) => hs.has(c.h) && es.has(c.e));
      return { ...base, kind, hypotheses, evidence, cells, reading: deDash(clip(raw.reading, 500)) };
    }
    case 'series': {
      const q = (raw.query && typeof raw.query === 'object' ? raw.query : {}) as Record<string, unknown>;
      const metric = clip(q.metric, 40);
      const entities = (Array.isArray(q.entities) ? q.entities : []).map((e) => clip(e, 60)).filter(Boolean).slice(0, 6);
      if (!METRIC_CODES.has(metric) || !entities.length) return why(`unknown metric ${metric} or no entities`);
      return { ...base, kind, query: { metric, entities, from: clip(q.from, 10) || undefined, to: clip(q.to, 10) || undefined }, resolved: null };
    }
    case 'network': {
      const nodes = ARR(raw.nodes).slice(0, 18).map((n, i) => ({ id: clip(n.id, 24) || `n${i + 1}`, label: deDash(clip(n.label, 48)), group: (NODE_GROUPS as readonly string[]).includes(String(n.group)) ? (String(n.group) as typeof NODE_GROUPS[number]) : 'other' as const }))
        .filter((n, i, a) => n.label && a.findIndex((x) => x.id === n.id) === i);
      const ns = new Set(nodes.map((n) => n.id));
      const edges = ARR(raw.edges).slice(0, 30).map((e) => ({ from: clip(e.from, 24), to: clip(e.to, 24), label: deDash(clip(e.label, 48)), source: src(e.source) || undefined }))
        .filter((e) => ns.has(e.from) && ns.has(e.to) && e.from !== e.to);
      return nodes.length >= 3 && edges.length >= 2 ? { ...base, kind, nodes, edges } : why('needs three nodes and two links');
    }
    case 'excerpt': {
      const source = src(raw.source);
      const text = deDash(clip(raw.text, 900));
      if (!source || !passageSupported(text, d, source)) return why('the passage is not one the research quoted');
      const wc = wordCount(text);
      const highlights = (Array.isArray(raw.highlights) ? raw.highlights : []).map((h) => clip(h, 160)).filter((h) => h && text.includes(h)).slice(0, 4);
      return wc <= 90 ? { ...base, kind, source, text, highlights, note: raw.note ? deDash(clip(raw.note, 300)) : undefined } : why('passage too long');
    }
    case 'quadrant': {
      const axis = (v: unknown) => { const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; return { low: deDash(clip(o.low, 40)), high: deDash(clip(o.high, 40)) }; };
      const points = ARR(raw.points).slice(0, 12).map((p) => ({ label: deDash(clip(p.label, 40)), x: Math.max(0, Math.min(1, Number(p.x))), y: Math.max(0, Math.min(1, Number(p.y))), note: p.note ? deDash(clip(p.note, 200)) : undefined, source: src(p.source) || undefined }))
        .filter((p) => p.label && Number.isFinite(p.x) && Number.isFinite(p.y));
      const x = axis(raw.x); const y = axis(raw.y);
      return points.length >= 2 && x.low && y.low ? { ...base, kind, x, y, points } : why('needs axes and two points');
    }
    case 'table': {
      const columns = (Array.isArray(raw.columns) ? raw.columns : []).map((c) => deDash(clip(c, 40))).filter(Boolean).slice(0, 6);
      if (columns.length < 2) return why('needs two columns');
      const rows = ARR(raw.rows).slice(0, 14).map((r) => {
        const cells = (Array.isArray(r.cells) ? r.cells : []).map((c) => deDash(clipWords(c, 220)));
        while (cells.length < columns.length) cells.push('');
        return { cells: cells.slice(0, columns.length), source: src(r.source) || undefined };
      }).filter((r) => r.cells.some(Boolean));
      return rows.length ? { ...base, kind, columns, rows } : why('no rows');
    }
    case 'flow': {
      const steps = ARR(raw.steps).slice(0, 7).map((s) => ({ title: deDash(clip(s.title, 80)), detail: deDash(clip(s.detail, 260)), source: src(s.source) || undefined })).filter((s) => s.title);
      return steps.length >= 2 ? { ...base, kind, steps } : why('needs two steps');
    }
    case 'evidence':
      return { ...base, kind };
    default:
      return why('unknown kind');
  }
}

export function validateStory(raw: unknown, ctx: StoryContext): { story: SavantStory; dropped: string[] } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const dropped: string[] = [];
  const known = dossierNumbers(ctx.dossier);
  const md = (v: unknown) => cleanMd(v, ctx);

  const judgments: Judgment[] = ARR(o.judgments).slice(0, 5).map((j) => ({
    text: deDash(clip(j.text, 400)),
    likelihood: normLikelihood(j.likelihood),
    confidence: normConfidence(j.confidence),
    basis: md(j.basis),
  })).filter((j) => j.text).map(settleJudgment);

  // Exhibits first, so blocks can drop references to a dropped one.
  const exhibitsRaw = ARR(o.exhibits);
  const exhibits: Exhibit[] = [];
  for (const x of exhibitsRaw) {
    const v = validateExhibit(x, ctx, known, dropped);
    if (v && !exhibits.some((e) => e.id === v.id)) exhibits.push(v);
  }
  const exhibitIds = new Set(exhibits.map((e) => e.id));

  const usedIds = new Set<string>();
  let placed = 0;
  const cap = EXHIBIT_CAP[ctx.visual];
  const blocks: Block[] = [];
  for (const b of ARR(o.blocks).slice(0, 120)) {
    const t = String(b.type ?? '');
    if (t === 'p') { const m = md(b.md); if (m) blocks.push({ type: 'p', md: m }); }
    else if (t === 'h') {
      const text = deDash(clip(b.text, 120));
      if (!text) continue;
      let id = slug(clip(b.id, 48) || text); let n = 2;
      while (usedIds.has(id)) id = `${slug(text)}-${n++}`;
      usedIds.add(id);
      blocks.push({ type: 'h', id, text });
    } else if (t === 'quote') {
      const text = deDash(clip(b.text, 300));
      if (text && wordCount(text) <= 45) blocks.push({ type: 'quote', text });
    } else if (t === 'exhibit') {
      const id = clip(b.id, 12);
      if (exhibitIds.has(id) && !blocks.some((x) => x.type === 'exhibit' && x.id === id)) {
        if (placed < cap) { blocks.push({ type: 'exhibit', id }); placed++; }
        else dropped.push(`exhibit ${id} over the appetite cap (${cap})`);
      }
    } else if (t === 'callout') {
      const tone = (['finding', 'counter', 'method', 'note'] as const).find((x) => x === b.tone) ?? 'note';
      const m = md(b.md);
      if (m) blocks.push({ type: 'callout', tone, title: deDash(clip(b.title, 100)), md: m });
    }
  }
  const placedIds = new Set(blocks.filter((b): b is Extract<Block, { type: 'exhibit' }> => b.type === 'exhibit').map((b) => b.id));
  const keptExhibits = exhibits.filter((e) => placedIds.has(e.id));
  for (const e of exhibits) if (!placedIds.has(e.id)) dropped.push(`exhibit ${e.id} never placed in the story`);

  const counter = md(o.counter);
  const changeView = (Array.isArray(o.change_view ?? o.changeView) ? ((o.change_view ?? o.changeView) as unknown[]) : []).map((c) => deDash(clip(c, 300))).filter(Boolean).slice(0, 6);
  const method = md(o.method);

  // Sources: every dossier source a field or exhibit cites, in reading order.
  const draft = { judgments, blocks, counter, sources: [] as StorySource[] };
  const cited = new Set<string>();
  const scan = (s: string) => { for (const m of s.matchAll(CITE_RE)) cited.add(m[1]); };
  for (const j of judgments) scan(j.basis);
  for (const b of blocks) if (b.type === 'p' || b.type === 'callout') scan(b.md);
  scan(counter); scan(method);
  for (const e of keptExhibits) {
    for (const s of e.sources) cited.add(s);
    const any = e as unknown as Record<string, unknown>;
    for (const key of ['items', 'events', 'evidence', 'rows', 'steps', 'points', 'edges']) for (const it of ARR(any[key])) if (typeof it.source === 'string') cited.add(it.source);
    if (e.kind === 'excerpt') cited.add(e.source);
    if (e.kind === 'evidence') for (const s of ctx.dossier.sources) cited.add(s.id);
  }
  const sources: StorySource[] = ctx.dossier.sources.filter((s) => cited.has(s.id)).map((s) => ({ ...s }));
  draft.sources = sources;
  const order = citationOrder(draft);
  sources.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));

  const prose = [...blocks.map((b) => (b.type === 'p' || b.type === 'callout' ? b.md : '')), counter].join(' ');
  const story: SavantStory = {
    version: 2,
    kicker: deDash(clip(o.kicker, 40)) || 'Investigation',
    title: deDash(clip(o.title, 160)) || ctx.dossier.target,
    dek: deDash(clip(o.dek, 420)),
    question: deDash(clipWords(o.question, 420)) || clipWords(ctx.dossier.question, 420),
    readMinutes: Math.max(3, Math.round(wordCount(prose) / 230)),
    judgments,
    blocks,
    exhibits: keptExhibits,
    counter,
    changeView,
    method,
    sources,
  };
  return { story, dropped };
}

// ---------------------------------------------------------------- flatten

// The story as HTML for the PDF and the email (the web renders the
// structured story). Cites become numbered links to the source url.
export function storyMarkdown(story: SavantStory, opts: { judgments?: boolean } = {}): string {
  const order = citationOrder(story);
  const urlOf = new Map(story.sources.map((s) => [s.id, s.url]));
  const cites = (md: string) => md.replace(CITE_RE, (_m, id: string) => {
    const n = order.get(id); const url = urlOf.get(id);
    return n && url ? ` [${n}](${url})` : '';
  });
  const exNum = new Map<string, number>();
  for (const b of story.blocks) if (b.type === 'exhibit' && !exNum.has(b.id)) exNum.set(b.id, exNum.size + 1);
  const exById = new Map(story.exhibits.map((e) => [e.id, e]));
  const out: string[] = [];
  if (story.dek) out.push(`*${story.dek}*`);
  if (story.judgments.length && opts.judgments !== false) {
    out.push('**The bottom line.**');
    out.push(story.judgments.map((j) => `- **${j.likelihood[0].toUpperCase()}${j.likelihood.slice(1)} (${j.confidence} confidence).** ${j.text} ${cites(j.basis)}`.trim()).join('\n'));
  }
  for (const b of story.blocks) {
    if (b.type === 'p') out.push(cites(b.md));
    else if (b.type === 'h') out.push(`**${b.text}**`);
    else if (b.type === 'quote') out.push(`> ${b.text}`);
    else if (b.type === 'callout') out.push(`**${b.title || 'Note'}.** ${cites(b.md)}`);
    else if (b.type === 'exhibit') {
      const e = exById.get(b.id);
      if (e) out.push(`*Exhibit ${exNum.get(b.id)}: ${e.title}. ${e.caption}*`);
    }
  }
  if (story.counter) { out.push('**The case against.**'); out.push(cites(story.counter)); }
  if (story.changeView.length) { out.push('**What would change our view.**'); out.push(story.changeView.map((c) => `- ${c}`).join('\n')); }
  if (story.method) { out.push('**How this was done.**'); out.push(cites(story.method)); }
  return out.join('\n\n');
}

// ---------------------------------------------------------------- checks

const MACHINERY = /\b(argument map|logic tree|bridge-claim|evidence rows?|the atlas records?|confidence score|signal [SPIX]\d+)\b/i;
const BARE_CODE = /(^|[\s(])(Q\d-S\d[A-C]|B\d{1,2})(?=[\s.,;:)]|$)/;
const ALLEGATION = /\b(fraud\w*|illegal\w*|unlawful\w*|misled|misleading|deceptive|deceiv\w*|violat\w*|cover[- ]up|scheme|kickbacks?|manipulat\w*|lied|lying)\b/i;

export function storyChecks(story: SavantStory, opts: { avoidNames?: string[]; lengthWords?: number } = {}): string[] {
  const out: string[] = [];
  const grade = new Map(story.sources.map((s) => [s.id, s.grade]));
  const paras: { where: string; md: string }[] = [
    ...story.judgments.map((j, i) => ({ where: `judgment ${i + 1}`, md: `${j.text} ${j.basis}` })),
    ...story.blocks.flatMap((b, i) => (b.type === 'p' || b.type === 'callout' ? [{ where: `block ${i + 1}`, md: b.md }] : [])),
    { where: 'counter-case', md: story.counter },
  ];
  for (const p of paras) {
    if (/—/.test(p.md)) out.push(`${p.where}: em dash`);
    if (MACHINERY.test(p.md)) out.push(`${p.where}: internal machinery wording ("${p.md.match(MACHINERY)?.[0]}")`);
    if (BARE_CODE.test(p.md)) out.push(`${p.where}: a bare position code`);
    for (const sentence of p.md.split(/(?<=[.!?])\s+/)) {
      if (!ALLEGATION.test(sentence)) continue;
      const ids = [...sentence.matchAll(CITE_RE)].map((m) => m[1]);
      if (!ids.some((id) => grade.get(id) === 'A')) out.push(`${p.where}: reads as an allegation without a primary source ("${sentence.slice(0, 120)}")`);
    }
    for (const name of opts.avoidNames ?? []) if (name && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(p.md)) out.push(`${p.where}: names ${name}, which Savant does not cover`);
  }
  const HAS_CITE = /\[\^d\d+\]/;
  story.blocks.forEach((b, i) => {
    if (b.type === 'p' && wordCount(b.md) > 45 && !HAS_CITE.test(b.md) && !/\]\(/.test(b.md)) out.push(`block ${i + 1}: a long paragraph with no source`);
  });
  story.judgments.forEach((j, i) => { if (!/\[\^d\d+\]/.test(j.basis)) out.push(`judgment ${i + 1}: basis has no source`); });
  for (const e of story.exhibits) if (!e.sources.length && e.kind !== 'evidence') out.push(`exhibit ${e.id}: no source line`);
  if (!story.counter) out.push('no counter-case');
  if (story.judgments.length < 3) out.push(`only ${story.judgments.length} judgments`);
  const words = story.blocks.reduce((n, b) => n + (b.type === 'p' ? wordCount(b.md) : 0), 0);
  if (opts.lengthWords && (words < opts.lengthWords * 0.6 || words > opts.lengthWords * 1.5)) out.push(`length ${words} words against a target of ${opts.lengthWords}`);
  return [...new Set(out)].slice(0, 40);
}

// ---------------------------------------------------------------- revision

export interface StoryPatch { target: string; md: string | null }   // 'block:7' | 'judgment:2:text' | 'judgment:2:basis' | 'counter' | 'exhibit:x3' (null removes)

// Apply the reviser's patches. A patch may not introduce a number the text
// it replaces did not state; such patches are rejected and reported.
export function applyPatches(story: SavantStory, patches: StoryPatch[], ctx: StoryContext): { story: SavantStory; applied: number; rejected: string[] } {
  const s: SavantStory = JSON.parse(JSON.stringify(story));
  const rejected: string[] = [];
  let applied = 0;
  const known = dossierNumbers(ctx.dossier);
  const keepsNumbers = (before: string, after: string) => numberTokens(after).every((n) => numberTokens(before).includes(n) || known.has(n));
  const removeExhibits = new Set<string>();
  for (const p of patches.slice(0, 30)) {
    const t = String(p.target || '');
    const md = p.md === null ? null : cleanMd(p.md, ctx);
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^block:(\d+)$/))) {
      const i = Number(m[1]) - 1;
      const b = s.blocks[i];
      if (!b || (b.type !== 'p' && b.type !== 'callout')) { rejected.push(`${t}: not a paragraph`); continue; }
      if (md === null) { s.blocks[i] = { type: 'p', md: '' }; applied++; continue; }
      if (!keepsNumbers(b.md, md)) { rejected.push(`${t}: introduced a number`); continue; }
      s.blocks[i] = { ...b, md }; applied++;
    } else if ((m = t.match(/^judgment:(\d+):(text|basis)$/))) {
      const j = s.judgments[Number(m[1]) - 1];
      if (!j || md === null) { rejected.push(`${t}: no such judgment`); continue; }
      const before = m[2] === 'text' ? j.text : j.basis;
      if (!keepsNumbers(before, md)) { rejected.push(`${t}: introduced a number`); continue; }
      if (m[2] === 'text') s.judgments[Number(m[1]) - 1] = settleJudgment({ ...j, text: md.replace(CITE_RE, '') }); else j.basis = md;
      applied++;
    } else if (t === 'counter' && md !== null) {
      if (!keepsNumbers(s.counter, md)) { rejected.push(`${t}: introduced a number`); continue; }
      s.counter = md; applied++;
    } else if ((m = t.match(/^exhibit:(\w+)$/)) && md === null) {
      removeExhibits.add(m[1]); applied++;
    } else {
      rejected.push(`${t}: not a patchable target`);
    }
  }
  s.blocks = s.blocks.filter((b) => !(b.type === 'p' && !b.md) && !(b.type === 'exhibit' && removeExhibits.has(b.id)));
  s.exhibits = s.exhibits.filter((e) => !removeExhibits.has(e.id));
  return { story: s, applied, rejected };
}

// ---------------------------------------------------------------- names

// Plain text or markdown without the sentences that name one of `names`.
export function dropSentencesNaming(text: string, names: string[]): string {
  const pats = names.map((n) => n.trim()).filter((n) => n.length >= 3)
    .map((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'));
  if (!pats.length || !pats.some((p) => p.test(text))) return text;
  return text.split(/(?<=[.!?](?:\s*\[\^d\d+\])*)\s+/).filter((s) => !pats.some((p) => p.test(s))).join(' ').trim();
}

// Remove every sentence that names one of `names` (whole words, any case):
// from paragraphs, callouts, judgment bases and the counter-case; a judgment
// whose own text names one is dropped, as is an exhibit whose title, caption
// or labels do. The last guard behind the prompts for names Savant does not
// cover. Returns what it removed, for the diagnostics.
export function scrubNames(story: SavantStory, names: string[]): { story: SavantStory; removed: string[] } {
  const pats = names.map((n) => n.trim()).filter((n) => n.length >= 3)
    .map((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'));
  if (!pats.length) return { story, removed: [] };
  const hit = (s: string) => pats.some((p) => p.test(s));
  const removed: string[] = [];
  const scrub = (md: string, where: string) => {
    if (!hit(md)) return md;
    const kept = md.split(/(?<=[.!?](?:\s*\[\^d\d+\])*)\s+/).filter((sentence) => {
      if (!hit(sentence)) return true;
      removed.push(`${where}: "${sentence.slice(0, 90)}"`);
      return false;
    });
    return kept.join(' ').trim();
  };
  const s: SavantStory = JSON.parse(JSON.stringify(story));
  s.judgments = s.judgments.filter((j, i) => {
    if (hit(j.text)) { removed.push(`judgment ${i + 1} dropped`); return false; }
    j.basis = scrub(j.basis, `judgment ${i + 1}`);
    return true;
  });
  s.blocks = s.blocks.map((b, i) => (b.type === 'p' || b.type === 'callout' ? { ...b, md: scrub(b.md, `block ${i + 1}`) } : b))
    .filter((b) => !((b.type === 'p' || b.type === 'callout') && !b.md) && !(b.type === 'quote' && hit(b.text)) && !(b.type === 'h' && hit(b.text)));
  const badEx = new Set(s.exhibits.filter((e) => hit(JSON.stringify({ t: e.title, c: e.caption, ...(e as unknown as Record<string, unknown>) }).replace(/"(id|kind|sources|source|url)":"[^"]*"/g, ''))).map((e) => e.id));
  for (const id of badEx) removed.push(`exhibit ${id} dropped`);
  s.exhibits = s.exhibits.filter((e) => !badEx.has(e.id));
  s.blocks = s.blocks.filter((b) => !(b.type === 'exhibit' && badEx.has(b.id)));
  s.counter = scrub(s.counter, 'counter-case');
  s.dek = hit(s.dek) ? '' : s.dek;
  s.changeView = s.changeView.filter((c) => !hit(c));
  s.method = scrub(s.method, 'method');
  return { story: s, removed };
}
