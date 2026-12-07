// Savant 2's evidence file (2026-12-06), pure: what the research legs hand
// the writer. The research model proposes sources and evidence; this module
// keeps only sources the research actually found or read (a web result, a
// fetched page, an Atlas record by tag or code), assigns stable ids (d1, d2,
// ...), merges passes, and renders the file for the next prompt. Plain-Node
// loadable (no imports).

import type { Grade, SourceType } from './story-types';

export interface DossierSource {
  id: string;            // d1, d2, ...
  title: string;
  publisher: string | null;
  url: string;           // external url or internal Atlas href
  type: SourceType;
  grade: Grade;
  date: string | null;
  quote: string | null;  // the passage the research used, at most ~60 words
}

export interface DossierEvidence {
  id: string;            // e1, e2, ...
  text: string;          // what the source shows, one or two sentences
  source: string;        // DossierSource id
  figures: { label: string; value: string; unit: string | null; date: string | null }[];
  bears: { h: string; fit: number }[];  // fit -2..2 against each explanation
}

export interface Dossier {
  target: string;
  question: string;
  summary: string;
  hypotheses: { id: string; label: string }[];
  sources: DossierSource[];
  evidence: DossierEvidence[];
  timeline: { date: string; event: string; source: string }[];
  actors: { name: string; role: string; group: string }[];
  openLeads: string[];
  stats: { legs: number; rounds: number; toolCalls: number; webSearches: number; webFetches: number };
  queries: { tool: string; query: string; leg: number; round: number }[];
}

// What the research loop saw, keyed by normalized url (web results and
// fetched pages) or by Atlas tag/code (records the tools returned).
export interface CorpusEntry {
  url: string;
  title: string;
  publisher: string | null;
  date: string | null;
  text: string | null;   // a fetched page's text (clipped); null for a search hit
  kind: 'web_search' | 'web_fetch' | 'atlas';
}

export const emptyDossier = (target: string, question: string): Dossier => ({
  target, question, summary: '', hypotheses: [], sources: [], evidence: [], timeline: [], actors: [], openLeads: [],
  stats: { legs: 0, rounds: 0, toolCalls: 0, webSearches: 0, webFetches: 0 }, queries: [],
});

export function normUrl(u: string): string {
  return String(u || '').trim().replace(/#.*$/, '').replace(/^http:\/\//i, 'https://').replace(/^https:\/\/www\./i, 'https://').replace(/\/+$/, '').toLowerCase();
}
export function hostOf(u: string): string {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const SOURCE_TYPES: SourceType[] = ['primary', 'company', 'reporting', 'data', 'research', 'atlas'];
const GRADES: Grade[] = ['A', 'B', 'C', 'D'];
// Official and primary hosts: a document there may carry grade A. Any
// government host (.gov, .gov.<cc>, .gouv.<cc>, .mil) counts, plus the
// named regulators, courts, central banks and statistical offices below.
const PRIMARY_HOST = /(\.gov|\.gov\.[a-z]{2}|\.gouv\.[a-z]{2}|\.mil)$|(^|\.)(sec\.gov|federalreserve\.gov|fdic\.gov|occ\.gov|occ\.treas\.gov|consumerfinance\.gov|ffiec\.gov|treasury\.gov|fincen\.gov|bis\.org|bis\.doc\.gov|ftc\.gov|justice\.gov|uscourts\.gov|courtlistener\.com|europa\.eu|eba\.europa\.eu|ecb\.europa\.eu|bankofengland\.co\.uk|fca\.org\.uk|imf\.org|bls\.gov|census\.gov|congress\.gov|federalregister\.gov|regulations\.gov|nist\.gov|whitehouse\.gov|gov\.uk|data\.gov|arxiv\.org)$/;

const clip = (s: unknown, n: number): string => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const dedash = (s: string) => s.replace(/\s*—\s*/g, ', ');
const words = (s: string, n: number) => { const w = s.split(/\s+/).filter(Boolean); return w.length > n ? `${w.slice(0, n).join(' ')}…` : s; };
const DATE_RE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

export interface IngestContext {
  prior: Dossier | null;
  corpus: Map<string, CorpusEntry>;      // normUrl -> entry, plus 'atlas:<TAG>' / 'code:<code>' keys
  tagHrefs: Map<string, string>;          // S3 -> /signals/<id>, I4 -> https://...
  codeHrefs: Map<string, string>;         // '3.5' / 'B2' / 'Q1-S1A' -> href
  blockDomains: string[];
  target: string;
  question: string;
  leg: number;
}

// Resolve a model-written source reference to a captured url, or null.
export function resolveRef(ref: string, ctx: Pick<IngestContext, 'corpus' | 'tagHrefs' | 'codeHrefs'>): { url: string; entry: CorpusEntry | null } | null {
  const r = String(ref || '').trim().replace(/^\[|\]$/g, '');
  if (!r) return null;
  const tag = r.match(/^(?:atlas:)?(?:signal|paper|item|fact|report|history)?\s*([SPIXRH]\d{1,4})$/i);
  if (tag) {
    const t = tag[1].toUpperCase();
    const href = ctx.tagHrefs.get(t);
    return href ? { url: href, entry: ctx.corpus.get(`atlas:${t}`) ?? null } : null;
  }
  const code = r.match(/^(?:claim|bridge|stance|code:)?\s*(\d\.\d{1,2}|B\d{1,2}|Q\d-S\d[A-C])$/i);
  if (code) {
    const href = ctx.codeHrefs.get(code[1].toUpperCase()) ?? ctx.codeHrefs.get(code[1]);
    return href ? { url: href, entry: null } : null;
  }
  if (/^https?:\/\//i.test(r)) {
    const e = ctx.corpus.get(normUrl(r));
    return e ? { url: e.url, entry: e } : null;
  }
  if (r.startsWith('/')) {
    for (const href of [...ctx.tagHrefs.values(), ...ctx.codeHrefs.values()]) if (href === r) return { url: r, entry: null };
  }
  return null;
}

// Fold one research pass's submitted file into the running dossier.
export function ingestDossier(raw: unknown, ctx: IngestContext): { dossier: Dossier; dropped: string[] } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const prior = ctx.prior ?? emptyDossier(ctx.target, ctx.question);
  const dropped: string[] = [];
  const sources = [...prior.sources];
  const byUrl = new Map(sources.map((s) => [normUrl(s.url), s]));
  let nextS = sources.reduce((m, s) => Math.max(m, Number(s.id.slice(1)) || 0), 0);
  const refToId = new Map<string, string>();

  const rawSources = Array.isArray(o.sources) ? (o.sources as Record<string, unknown>[]) : [];
  for (const rs of rawSources.slice(0, 80)) {
    const ref = clip(rs.ref ?? rs.url, 600);
    const hit = resolveRef(ref, ctx);
    if (!hit) { dropped.push(`source not found in the research: ${ref.slice(0, 120)}`); continue; }
    const host = hostOf(hit.url);
    if (host && ctx.blockDomains.some((d) => host === d || host.endsWith(`.${d}`))) { dropped.push(`blocked domain: ${host}`); continue; }
    const key = normUrl(hit.url);
    let s = byUrl.get(key);
    if (!s) {
      const type = SOURCE_TYPES.includes(rs.type as SourceType) ? (rs.type as SourceType) : hit.url.startsWith('/') ? 'atlas' : 'reporting';
      let grade = GRADES.includes(String(rs.grade).toUpperCase() as Grade) ? (String(rs.grade).toUpperCase() as Grade) : 'C';
      // A grade A needs a primary host or an official data series; an Atlas
      // record is a summary of its source, so at most B.
      if (grade === 'A' && !(PRIMARY_HOST.test(host) || type === 'data')) grade = 'B';
      if (type === 'atlas' && grade === 'A') grade = 'B';
      const date = clip(rs.date, 10);
      s = {
        id: `d${++nextS}`,
        title: dedash(clip(rs.title || hit.entry?.title || host || ref, 200)),
        publisher: clip(rs.publisher || hit.entry?.publisher || host, 80) || null,
        url: hit.url,
        type,
        grade,
        date: DATE_RE.test(date) ? date : hit.entry?.date ?? null,
        quote: rs.quote ? dedash(words(clip(rs.quote, 700), 60)) : null,
      };
      sources.push(s);
      byUrl.set(key, s);
    } else if (!s.quote && rs.quote) {
      s.quote = dedash(words(clip(rs.quote, 700), 60));
    }
    refToId.set(ref, s.id);
    refToId.set(key, s.id);
  }
  const sid = (ref: unknown): string | null => {
    const r = clip(ref, 600);
    if (!r) return null;
    if (/^d\d+$/.test(r) && sources.some((s) => s.id === r)) return r;
    if (refToId.has(r)) return refToId.get(r)!;
    const hit = resolveRef(r, ctx);
    return hit ? byUrl.get(normUrl(hit.url))?.id ?? null : null;
  };

  const hypotheses = prior.hypotheses.length ? prior.hypotheses : (Array.isArray(o.hypotheses) ? (o.hypotheses as Record<string, unknown>[]) : [])
    .slice(0, 4).map((h, i) => ({ id: `h${i + 1}`, label: dedash(clip(h.label ?? h.statement ?? h, 220)) })).filter((h) => h.label);

  const evidence = [...prior.evidence];
  let nextE = evidence.reduce((m, e) => Math.max(m, Number(e.id.slice(1)) || 0), 0);
  for (const re of (Array.isArray(o.evidence) ? (o.evidence as Record<string, unknown>[]) : []).slice(0, 80)) {
    const source = sid(re.source_ref ?? re.source);
    const text = dedash(clip(re.text, 600));
    if (!source || !text) { dropped.push(`evidence without a found source: ${text.slice(0, 80)}`); continue; }
    const figures = (Array.isArray(re.figures) ? (re.figures as Record<string, unknown>[]) : []).slice(0, 6)
      .map((f) => ({ label: clip(f.label, 80), value: clip(f.value, 30), unit: clip(f.unit, 24) || null, date: clip(f.date, 10) || null }))
      .filter((f) => f.label && /\d/.test(f.value));
    const bears = (Array.isArray(re.bears) ? (re.bears as Record<string, unknown>[]) : [])
      .map((b) => ({ h: clip(b.h, 4), fit: Math.max(-2, Math.min(2, Math.round(Number(b.fit) || 0))) }))
      .filter((b) => hypotheses.some((h) => h.id === b.h));
    evidence.push({ id: `e${++nextE}`, text, source, figures, bears });
  }

  const timeline = [...prior.timeline];
  for (const t of (Array.isArray(o.timeline) ? (o.timeline as Record<string, unknown>[]) : []).slice(0, 30)) {
    const date = clip(t.date, 10);
    const source = sid(t.source_ref ?? t.source);
    const event = dedash(clip(t.event, 240));
    if (DATE_RE.test(date) && event && source) timeline.push({ date, event, source });
  }
  timeline.sort((a, b) => a.date.localeCompare(b.date));

  const actors = [...prior.actors];
  for (const a of (Array.isArray(o.actors) ? (o.actors as Record<string, unknown>[]) : []).slice(0, 24)) {
    const name = clip(a.name, 80);
    if (name && !actors.some((x) => x.name.toLowerCase() === name.toLowerCase())) actors.push({ name, role: dedash(clip(a.role, 160)), group: clip(a.group, 20) || 'other' });
  }

  return {
    dossier: {
      target: prior.target || ctx.target,
      question: prior.question || ctx.question,
      summary: dedash(clip(o.summary, 1600)) || prior.summary,
      hypotheses,
      sources,
      evidence,
      timeline: timeline.slice(0, 40),
      actors: actors.slice(0, 30),
      openLeads: (Array.isArray(o.open_leads) ? (o.open_leads as unknown[]) : []).map((l) => clip(l, 240)).filter(Boolean).slice(0, 10),
      stats: prior.stats,
      queries: prior.queries,
    },
    dropped,
  };
}

// The dossier as prompt text (for the next research pass and the writer).
export function dossierBrief(d: Dossier, maxChars = 60_000): string {
  const lines: string[] = [
    `TARGET: ${d.target}`,
    `KEY QUESTION: ${d.question}`,
    d.summary ? `SUMMARY SO FAR: ${d.summary}` : '',
    'COMPETING EXPLANATIONS:', ...d.hypotheses.map((h) => `- ${h.id}: ${h.label}`),
    '',
    'SOURCES (cite as [^id]; grade A primary/official, B established reporting or company statement, C single-source, D unverified):',
    ...d.sources.map((s) => `- ${s.id} [${s.grade}, ${s.type}] ${s.title}${s.publisher ? `, ${s.publisher}` : ''}${s.date ? `, ${s.date}` : ''} <${s.url}>${s.quote ? `\n    quote: "${s.quote}"` : ''}`),
    '',
    'EVIDENCE:',
    ...d.evidence.map((e) => `- ${e.id} (${e.source}) ${e.text}${e.figures.length ? ` | figures: ${e.figures.map((f) => `${f.label} = ${f.value}${f.unit ? ` ${f.unit}` : ''}${f.date ? ` (${f.date})` : ''}`).join('; ')}` : ''}${e.bears.length ? ` | bears: ${e.bears.map((b) => `${b.h} ${b.fit > 0 ? '+' : ''}${b.fit}`).join(', ')}` : ''}`),
    '',
    d.timeline.length ? 'TIMELINE:' : '', ...d.timeline.map((t) => `- ${t.date} ${t.event} (${t.source})`),
    d.actors.length ? 'ACTORS:' : '', ...d.actors.map((a) => `- ${a.name} (${a.group}): ${a.role}`),
    d.openLeads.length ? 'OPEN LEADS:' : '', ...d.openLeads.map((l) => `- ${l}`),
  ].filter((l) => l !== '');
  const text = lines.join('\n');
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n[... clipped]` : text;
}

// Every number the evidence file states (figures, evidence text, quotes),
// normalized, so an exhibit can be checked against it.
export function numberTokens(s: string): string[] {
  return (String(s).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, '').replace(/\.0+$/, '')).filter((n) => n.length > 0);
}
export function dossierNumbers(d: Dossier): Set<string> {
  const out = new Set<string>();
  const add = (s: string | null | undefined) => { for (const n of numberTokens(s ?? '')) out.add(n); };
  for (const e of d.evidence) { add(e.text); for (const f of e.figures) add(f.value); }
  for (const s of d.sources) add(s.quote);
  for (const t of d.timeline) add(t.event);
  return out;
}
