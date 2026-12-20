import { isTopicSlug } from './topics.ts';

// Preprint's deterministic rules: which papers may be picked, the shape and
// length of an item, and the checks a model's text must pass. PURE (the one
// import is the topic list), so scripts/test-preprint.mjs loads it in plain
// Node. The model proposes words; everything here decides what is published.

export const ISSUE_SIZE = 5;
// Raise this with any change to SCORE_SYSTEM (prompts.ts): it is stored on
// every scored paper (papers.score_version), so old and new scores can be
// told apart on the Frontier map.
export const SCORE_VERSION = 1;
export const KEEP_SCORE = 55;      // below this a paper is stored as rejected and never listed
export const PICK_SCORE = 70;      // below this a paper cannot lead the brief
export const CANDIDATE_DAYS = 7;   // how far back a paper can still be picked
export const MAX_PER_TOPIC = 2;

// Word limits: the reason the brief reads in two minutes. SOFT is what the
// writer is asked for, HARD is what code lets through.
export const WORD_LIMITS = {
  headline: { soft: 9, hard: 11 },
  takeaway: { soft: 24, hard: 30 },
  why: { soft: 24, hard: 30 },
  but: { soft: 18, hard: 24 },
} as const;
export type ItemField = keyof typeof WORD_LIMITS;
export const ITEM_FIELDS = Object.keys(WORD_LIMITS) as ItemField[];

export interface ItemText { headline: string; takeaway: string; why: string; but: string }
export interface ItemLink { label: string; url: string }

export function wordCount(s: string): number {
  const t = s.trim();
  return t ? t.split(/\s+/).length : 0;
}

export function overLimit(item: ItemText, which: 'soft' | 'hard' = 'soft'): ItemField[] {
  return ITEM_FIELDS.filter((f) => wordCount(item[f]) > WORD_LIMITS[f][which]);
}

// House copy rules on model text: no em dashes, no stray label the template
// already prints, straight single spaces, a headline without its full stop.
export function cleanItem(raw: Partial<Record<ItemField, unknown>>): ItemText {
  const tidy = (v: unknown) => String(v ?? '')
    .replace(/\s*[\u2014]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^(the takeaway|takeaway|why it matters|yes, but|but)\s*[:,]\s*/i, '')
    .trim();
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const stop = (s: string) => (s && !/[.!?]["')]?$/.test(s) ? `${s}.` : s);
  return {
    headline: cap(tidy(raw.headline)).replace(/\.$/, ''),
    takeaway: stop(cap(tidy(raw.takeaway))),
    why: stop(cap(tidy(raw.why))),
    but: stop(cap(tidy(raw.but))),
  };
}

export function isComplete(item: ItemText): boolean {
  return ITEM_FIELDS.every((f) => wordCount(item[f]) >= 3);
}

// ---------------------------------------------------------------- facts

const NUMBER_RE = /\d+(?:,\d{3})*(?:\.\d+)?/g;
const num = (s: string) => Number(s.replace(/,/g, ''));
const decimals = (s: string) => (s.split('.')[1] ?? '').length;

// Numbers in the item that the paper never states. A rounded figure counts as
// stated ("94%" for 94.4), and so does a fraction given as a percentage.
// Years and small counts written as digits are checked like any other number.
export function unsupportedNumbers(text: string, source: string): string[] {
  const stated = new Set((source.match(NUMBER_RE) ?? []).map(num));
  const all = [...stated];
  return [...new Set(text.match(NUMBER_RE) ?? [])].filter((raw) => {
    const n = num(raw);
    if (stated.has(n)) return false;
    const unit = 10 ** -decimals(raw);
    return !all.some((s) => Math.abs(s - n) < unit / 2 + 1e-9 || Math.abs(s * 100 - n) < unit / 2 + 1e-9);
  });
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9%.]+/g, ' ').trim();

// Does the checker's quote really come from the paper? A correction the paper
// does not back is ignored: an invented objection is as bad as an invented claim.
export function quoteInSource(quote: string, source: string): boolean {
  const q = plain(quote);
  if (q.split(' ').length < 5) return false;
  const s = plain(source);
  if (s.includes(q)) return true;
  // Tolerate a trimmed or ellipsized quote: any run of 8 words that matches.
  const w = q.split(' ');
  for (let i = 0; i + 8 <= w.length; i++) if (s.includes(w.slice(i, i + 8).join(' '))) return true;
  return false;
}

// ---------------------------------------------------------------- picks

export interface Candidate { id: string; topic: string; score: number }

export const VISUAL_TOPICS = new Set(['vision', 'documents']);

// The editor model returns its picks best first, and its one best paper about
// images, screens or documents. These rules make the five hang together: no
// paper below the bar, at most two on one topic, and the visual pick in the
// last slot when none of the five is one. The topic cap bends before the
// editor's judgment does: an over-represented pick still beats a paper the
// editor never chose, so `pool` (best score first) is only a last resort.
// Returns the order to write in; the caller takes the first that survive.
export function arrangePicks(ranked: Candidate[], pool: Candidate[], visual: Candidate | null = null, size = ISSUE_SIZE): Candidate[] {
  const ok = (c: Candidate) => c.score >= PICK_SCORE && isTopicSlug(c.topic);
  const seen = new Set<string>();
  const fresh = (list: Candidate[]) => list.filter((c) => ok(c) && !seen.has(c.id) && seen.add(c.id));
  const chosen = fresh(ranked);
  const lead: Candidate[] = [];
  const over: Candidate[] = [];
  const count = new Map<string, number>();
  for (const c of chosen) {
    const n = count.get(c.topic) ?? 0;
    if (n < MAX_PER_TOPIC) { lead.push(c); count.set(c.topic, n + 1); } else over.push(c);
  }
  const order = [...lead, ...over];
  const isVisual = (c: Candidate) => VISUAL_TOPICS.has(c.topic) || c.id === visual?.id;
  if (visual && ok(visual) && !order.slice(0, size).some(isVisual)) {
    const rest = order.filter((c) => c.id !== visual.id);
    order.splice(0, order.length, ...rest.slice(0, size - 1), visual, ...rest.slice(size - 1));
    seen.add(visual.id);
  }
  return [...order, ...fresh([...pool].sort((a, b) => b.score - a.score))];
}

// ---------------------------------------------------------------- links

const URL_RE = /https?:\/\/[^\s<>"'{}\\|^`\]]+/g;
const HOSTS: [RegExp, string][] = [
  [/^(www\.)?github\.com$/, 'Code'],
  [/^(www\.)?huggingface\.co$/, 'Hugging Face'],
  [/^(www\.)?modelscope\.(cn|com)$/, 'Dataset'],
  [/\.github\.io$/, 'Project page'],
];

// Links the authors give for their own work: anything in the abstract or the
// arXiv comment, or in the body right after words that claim it. A repository
// the paper merely cites is not offered as the paper's code.
export function ownLinks(abstract: string, comments: string, body: string): ItemLink[] {
  const found: string[] = [...`${abstract} ${comments}`.matchAll(URL_RE)].map((m) => m[0]);
  for (const m of body.matchAll(URL_RE)) {
    const before = body.slice(Math.max(0, (m.index ?? 0) - 90), m.index).toLowerCase();
    if (/(our|the) (code|data|dataset|benchmark|project page)|code (is|and)|available at|we release|open[- ]source[sd]?|project page/.test(before)) found.push(m[0]);
  }
  const out: ItemLink[] = [];
  for (const raw of found) {
    let u: URL;
    try { u = new URL(raw.replace(/[.,;:)]+$/, '')); } catch { continue; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
    const host = HOSTS.find(([re]) => re.test(u.hostname));
    if (!host) continue;
    if (host[1] !== 'Project page' && u.pathname.split('/').filter(Boolean).length < 2) continue;
    const label = host[1] === 'Hugging Face' ? (u.pathname.startsWith('/datasets/') ? 'Dataset' : 'Model') : host[1];
    const url = `https://${u.hostname}${u.pathname.replace(/\/$/, '')}`;
    if (!out.some((l) => l.url === url || l.label === label)) out.push({ label, url });
  }
  return out.slice(0, 2);
}

export function paperLinks(arxivId: string | null, url: string): ItemLink[] {
  return arxivId
    ? [{ label: 'Paper', url: `https://arxiv.org/abs/${arxivId}` }, { label: 'PDF', url: `https://arxiv.org/pdf/${arxivId}` }]
    : [{ label: 'Paper', url }];
}

// ---------------------------------------------------------------- reading

export function readMinutes(items: ItemText[]): number {
  const words = items.reduce((n, i) => n + ITEM_FIELDS.reduce((m, f) => m + wordCount(i[f]), 0), 0);
  return Math.max(1, Math.round(words / 200));
}

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
export function issueStrap(items: ItemText[]): string {
  const n = items.length;
  const m = readMinutes(items);
  return `${COUNT_WORDS[n] ?? n} AI paper${n === 1 ? '' : 's'} in ${m === 1 ? 'a minute' : `${(COUNT_WORDS[m] ?? String(m)).toLowerCase()} minutes`}`;
}
