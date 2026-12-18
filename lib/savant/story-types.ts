// Savant 2's story format (2026-12-06): what the analysis-and-story leg
// writes and what the web renderer (components/savant/story/*) draws. The
// writer chooses the blocks and exhibits that tell the week's story (the
// generative part); the components are a fixed, tested kit (the UI part).
// Every number in an exhibit comes from the evidence file or a server query;
// every source a block cites is in `sources`, which the engine builds only
// from what the research actually found or read.
//
// Pure and dependency-free: the engine, the renderer, the PDF flattener and
// plain-Node tests all import it.
//
// Citations in any `md` field: `[^d3]` after the sentence it supports, where
// d3 is a StorySource id. Markdown subset: paragraphs, **bold**, *italic*,
// [text](href) links to internal Atlas pages (/claim/..., /signals/...) or to
// a source's url.

// ICD 203 estimative language: the word is the judgment, the band is its meaning.
export type Likelihood =
  | 'almost no chance' | 'very unlikely' | 'unlikely' | 'roughly even chance'
  | 'likely' | 'very likely' | 'almost certain';
export const LIKELIHOOD_SCALE: { word: Likelihood; lo: number; hi: number }[] = [
  { word: 'almost no chance', lo: 1, hi: 5 },
  { word: 'very unlikely', lo: 5, hi: 20 },
  { word: 'unlikely', lo: 20, hi: 45 },
  { word: 'roughly even chance', lo: 45, hi: 55 },
  { word: 'likely', lo: 55, hi: 80 },
  { word: 'very likely', lo: 80, hi: 95 },
  { word: 'almost certain', lo: 95, hi: 99 },
];
export type Confidence = 'low' | 'moderate' | 'high';

// Source types and grades. A: a primary document or official data (a filing,
// an order, a transcript, a statistical release); B: established reporting
// with named sourcing, or the company's own statement; C: single-source or
// secondhand reporting; D: unverified (a rumor, an anonymous post). The
// renderer shows the grade beside every source.
export type SourceType = 'primary' | 'company' | 'reporting' | 'data' | 'research' | 'atlas';
export type Grade = 'A' | 'B' | 'C' | 'D';
export const GRADE_LABEL: Record<Grade, string> = {
  A: 'Primary document or official data',
  B: 'Established reporting or the company\'s own statement',
  C: 'Single-source or secondhand',
  D: 'Unverified',
};
export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  primary: 'Primary document', company: 'Company statement', reporting: 'Reporting',
  data: 'Data', research: 'Research paper', atlas: 'Halftone record',
};

export interface StorySource {
  id: string;                 // 'd1', 'd2', ... (stable within the issue)
  title: string;
  publisher: string | null;
  url: string;                // an external url, or an internal Atlas href
  type: SourceType;
  grade: Grade;
  date: string | null;        // YYYY-MM-DD when known
  quote: string | null;       // the passage the research used, at most ~60 words
}

export interface Judgment {
  text: string;               // one sentence, the judgment itself
  likelihood: Likelihood;
  confidence: Confidence;
  basis: string;              // md: why, with [^d] cites
}

export type Block =
  | { type: 'p'; md: string }
  | { type: 'h'; id: string; text: string }                // a section heading; id is the anchor
  | { type: 'quote'; text: string }                        // a pull quote lifted from the story's own text
  | { type: 'exhibit'; id: string }                        // places exhibits[id] here
  | { type: 'callout'; tone: 'finding' | 'counter' | 'method' | 'note'; title: string; md: string };

interface ExhibitBase {
  id: string;                 // 'x1', 'x2', ...
  title: string;              // a headline that states the point, not a label
  caption: string;            // one or two sentences: what to look at
  sources: string[];          // StorySource ids behind the exhibit
}

export type Exhibit =
  | (ExhibitBase & { kind: 'keynumbers'; items: { value: string; label: string; source: string }[] })
  | (ExhibitBase & { kind: 'timeline'; events: { date: string; title: string; detail?: string; source?: string }[] })
  | (ExhibitBase & {
      kind: 'ach';            // analysis of competing hypotheses
      hypotheses: { id: string; label: string }[];
      evidence: { id: string; text: string; source: string }[];
      cells: { h: string; e: string; fit: -2 | -1 | 0 | 1 | 2 }[];   // -2 strongly inconsistent ... 2 strongly consistent
      reading: string;        // which explanation survives and why
    })
  | (ExhibitBase & { kind: 'bars'; measure: string; unit: string; items: { label: string; value: number; source: string; highlight?: boolean }[] })
  | (ExhibitBase & {
      kind: 'series';         // a line chart from the metrics warehouse; the server fills `resolved`
      query: { metric: string; entities: string[]; from?: string; to?: string };
      resolved?: { unit: string; source: string; series: { name: string; points: { x: string; y: number }[] }[] } | null;
    })
  | (ExhibitBase & {
      kind: 'network';
      nodes: { id: string; label: string; group: 'company' | 'lab' | 'regulator' | 'investor' | 'person' | 'product' | 'other' }[];
      edges: { from: string; to: string; label: string; source?: string }[];
    })
  | (ExhibitBase & { kind: 'excerpt'; source: string; text: string; highlights: string[]; note?: string })
  | (ExhibitBase & {
      kind: 'quadrant';       // Savant's assessment, labeled as such
      x: { low: string; high: string };
      y: { low: string; high: string };
      points: { label: string; x: number; y: number; note?: string; source?: string }[];   // 0..1
    })
  | (ExhibitBase & { kind: 'table'; columns: string[]; rows: { cells: string[]; source?: string }[] })
  | (ExhibitBase & { kind: 'flow'; steps: { title: string; detail: string; source?: string }[] })
  | (ExhibitBase & { kind: 'evidence' });  // the evidence board: story.sources grouped by grade

export type ExhibitKind = Exhibit['kind'];

export interface SavantStory {
  version: 2;
  kicker: string;             // two to four words above the title ("Investigation", "Follow the money")
  title: string;
  dek: string;                // one or two sentences under the title
  question: string;           // the key question the investigation set out to answer
  readMinutes: number;
  judgments: Judgment[];      // three to five, the bottom line up front
  blocks: Block[];            // the story itself, lede first
  exhibits: Exhibit[];
  counter: string;            // md: the strongest case against the judgments
  changeView: string[];       // what would change the judgments
  method: string;             // md: how this was done, what could not be checked
  sources: StorySource[];
}

export interface IssueBrief { kind: 'map' | 'regulation' | 'research' | 'tools' | 'other'; title: string; md: string }

export interface LegDiagnostic {
  leg: string;
  status: 'ok' | 'fallback' | 'skipped' | 'error';
  model?: string;
  ms?: number;
  note?: string;              // the error message or what the fallback did
}

// ---------------------------------------------------------------- helpers

export const CITE_RE = /\[\^(d\d{1,3})\]/g;

// Footnote numbers in reading order: judgments, then blocks (with their
// callouts), then the counter-case; the evidence board and the source list
// use the same numbers. A source never cited keeps a number after the cited ones.
export function citationOrder(story: Pick<SavantStory, 'judgments' | 'blocks' | 'counter' | 'sources'>): Map<string, number> {
  const order = new Map<string, number>();
  const take = (md: string) => { for (const m of md.matchAll(CITE_RE)) if (!order.has(m[1])) order.set(m[1], order.size + 1); };
  for (const j of story.judgments) take(j.basis);
  for (const b of story.blocks) if (b.type === 'p' || b.type === 'callout') take(b.md);
  take(story.counter);
  for (const s of story.sources) if (!order.has(s.id)) order.set(s.id, order.size + 1);
  return order;
}

export function likelihoodBand(word: Likelihood): { lo: number; hi: number } {
  const b = LIKELIHOOD_SCALE.find((x) => x.word === word);
  return b ? { lo: b.lo, hi: b.hi } : { lo: 45, hi: 55 };
}
