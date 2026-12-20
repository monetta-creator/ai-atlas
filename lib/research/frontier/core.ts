// The Frontier map's rules. PURE (its one import is pure too): the page, the
// engine, the email and scripts/test-frontier.mjs all load it.

import { packCell, type Side, type Trend } from '../preprint/questions-core.ts';

export const LISTED_SCORE = 55;   // a paper is on the map from here (KEEP_SCORE)
export const PICK_SCORE = 70;     // can make the daily brief
export const STRONG_SCORE = 75;   // the map's default bar, and the hub chart's
export const SCORE_BARS = [75, 70, 55] as const;
export type ScoreBar = (typeof SCORE_BARS)[number];
export const EARLIER_LINKS = 3;   // nearest earlier papers kept per paper
export const MAX_EARLIER_DISTANCE = 0.6; // novelty when nothing earlier is in reach

// At the frontier: a strong paper, in the top twentieth of its own topic, and
// less like earlier work than three quarters of the papers of its week.
// Measured 2026-12-20 over 1,795 strong papers: 0.9 and 0.5 ringed 533 of
// them (in most topics every score of 75 is already in the top tenth), which
// marks nothing; 0.95 and 0.75 ring 157, about 13 a week, in all 14 topics.
export const FRONTIER_RULE = { minScore: 75, minStrength: 0.95, minNoveltyPct: 0.75 } as const;

export function isFrontier(score: number, strength: number, noveltyPct: number | null): boolean {
  return score >= FRONTIER_RULE.minScore && strength >= FRONTIER_RULE.minStrength && (noveltyPct ?? 0) >= FRONTIER_RULE.minNoveltyPct;
}

// ------------------------------------------------------------------ the dots

// One paper on the wire: [id, day index from the map's first day, score,
// topic index, flags, plain line ('' below PICK_SCORE: fetched when asked for)].
export type WireDot = [string, number, number, number, number, string];
export const FLAG_BRIEF = 1;
export const FLAG_FRONTIER = 2;

// Five steps of size and tone. The top three are the hub chart's own.
export const BANDS = [55, 70, 75, 80, 85] as const;
export function bandOf(score: number): number {
  return score >= 85 ? 4 : score >= 80 ? 3 : score >= 75 ? 2 : score >= 70 ? 1 : 0;
}
export const BAND_SIZE = [0.62, 0.8, 1, 1.18, 1.4];

// Where a score stands inside its topic: [score, share of the topic's scored
// papers at or above it], highest score first, down to the listing bar. Ties
// count against the paper, so "top 7%" is never flattering.
export type Ladder = [number, number][];
export function buildLadders(rows: { topic: string; score: number; n: number }[]): Record<string, Ladder> {
  const by = new Map<string, { score: number; n: number }[]>();
  for (const r of rows) { const list = by.get(r.topic) ?? []; list.push(r); by.set(r.topic, list); }
  const out: Record<string, Ladder> = {};
  for (const [topic, list] of by) {
    const total = list.reduce((t, r) => t + r.n, 0);
    let above = 0;
    const ladder: Ladder = [];
    for (const r of [...list].sort((x, y) => y.score - x.score)) {
      above += r.n;
      if (r.score >= LISTED_SCORE) ladder.push([r.score, above / total]);
    }
    out[topic] = ladder;
  }
  return out;
}
// The whole-number "top N%" for a score, or null when it cannot be said.
export function topPct(ladder: Ladder | undefined, score: number | null): number | null {
  if (!ladder || score === null || score < LISTED_SCORE) return null;
  let share: number | null = null;
  for (const [at, s] of ladder) { if (at >= score) share = s; else break; }
  return share === null ? null : Math.max(1, Math.ceil(share * 100 - 1e-9));
}

const DAY_MS = 86_400_000;
export const dayIndex = (start: string, day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS);
export const dayAt = (start: string, index: number) => new Date(Date.parse(`${start}T00:00:00Z`) + Math.round(index) * DAY_MS).toISOString().slice(0, 10);
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

// ------------------------------------------------------------------ the view

// The stretch of time on screen, in days from the map's first day.
export interface View { from: number; to: number }
export const MIN_SPAN = 4;
export type Level = 'far' | 'mid' | 'near';
export const FAR_PX = 7;   // below this many pixels a day, papers merge into weeks
export const NEAR_PX = 46; // from here, headlines are written beside the dots

export const levelOf = (pxPerDay: number): Level => (pxPerDay < FAR_PX ? 'far' : pxPerDay >= NEAR_PX ? 'near' : 'mid');

export function clampView(v: View, total: number): View {
  const span = Math.min(Math.max(v.to - v.from, Math.min(MIN_SPAN, total)), total);
  const from = Math.min(Math.max(v.from, 0), total - span);
  return { from, to: from + span };
}

// Zoom about a point of the plot (0 = left edge, 1 = right), which stays put.
export function zoomView(v: View, factor: number, at: number, total: number): View {
  const span = v.to - v.from;
  const next = Math.min(Math.max(span * factor, Math.min(MIN_SPAN, total)), total);
  const pivot = v.from + span * Math.min(Math.max(at, 0), 1);
  return clampView({ from: pivot - next * at, to: pivot - next * at + next }, total);
}

export const panView = (v: View, days: number, total: number): View => clampView({ from: v.from + days, to: v.to + days }, total);

// The view that ends on a day and shows `span` days before it.
export const viewEnding = (endIndex: number, span: number, total: number): View => clampView({ from: endIndex + 1 - span, to: endIndex + 1 }, total);

// ---------------------------------------------------------------- the layout

// How one topic's papers for one day sit in their cell. A busy day gets a
// finer screen instead of spilling over its neighbours: that is the halftone.
export interface CellLayout { r: number; pitch: number; rows: number; at: { dx: number; dy: number }[] }
export function cellLayout(n: number, cellW: number, laneH: number): CellLayout {
  let r = Math.min(Math.max(cellW * 0.11, 1.5), 7);
  let pitch = r * 2.55;
  let rows = Math.max(1, Math.min(9, Math.floor((laneH - 6) / pitch)));
  const room = Math.max(1, Math.floor(cellW / pitch)) * rows;
  if (n > room) {
    const k = Math.max(Math.sqrt(room / n), 0.9 / r); // never under 0.9px
    r *= k;
    pitch *= k;
    rows = Math.max(1, Math.floor((laneH - 4) / pitch));
  }
  return { r, pitch, rows, at: packCell(n, rows) };
}

// Far out, one dot stands for a topic's week: its area is the number of
// strong papers and its tone their average score.
export interface WeekDot { topic: number; week: number; n: number; mean: number; brief: number; frontier: number }
export function weekDots(dots: WireDot[]): WeekDot[] {
  const by = new Map<string, WeekDot & { sum: number }>();
  for (const d of dots) {
    const week = Math.floor(d[1] / 7);
    const key = `${d[3]}:${week}`;
    const w = by.get(key) ?? { topic: d[3], week, n: 0, mean: 0, sum: 0, brief: 0, frontier: 0 };
    w.n += 1;
    w.sum += d[2];
    if (d[4] & FLAG_BRIEF) w.brief += 1;
    if (d[4] & FLAG_FRONTIER) w.frontier += 1;
    by.set(key, w);
  }
  return [...by.values()].map(({ sum, ...w }) => ({ ...w, mean: Math.round(sum / w.n) }));
}

// Axis labels: about one every `gap` pixels, on days, weeks or months.
export function tickDays(v: View, pxPerDay: number, gap = 96): number[] {
  const want = gap / pxPerDay;
  const step = [1, 2, 7, 14, 28, 56].find((s) => s >= want) ?? 84;
  const out: number[] = [];
  for (let d = Math.ceil(v.from / step) * step; d < v.to; d += step) out.push(d);
  return out;
}

// ------------------------------------------------------------- the URL state

export type Lens = 'topics' | 'questions';
export interface MapState { by: Lens; min: ScoreBar; topic: string | null; question: string | null; paper: string | null; day: string | null; from: string | null; to: string | null }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export function parseState(sp: Record<string, string | string[] | undefined>, topics: string[]): MapState {
  const min = Number(first(sp.min));
  const pick = (v: string) => (UUID.test(v) ? v.toLowerCase() : null);
  const day = (v: string) => (isDay(v) ? v : null);
  return {
    by: first(sp.by) === 'questions' ? 'questions' : 'topics',
    min: (SCORE_BARS as readonly number[]).includes(min) ? (min as ScoreBar) : STRONG_SCORE,
    topic: topics.includes(first(sp.topic)) ? first(sp.topic) : null,
    question: pick(first(sp.question)),
    paper: pick(first(sp.paper)),
    day: day(first(sp.day)), from: day(first(sp.from)), to: day(first(sp.to)),
  };
}

// Only what differs from the default goes in the address.
export function stateQuery(s: Partial<MapState>): string {
  const out = new URLSearchParams();
  if (s.by === 'questions') out.set('by', 'questions');
  if (s.min && s.min !== STRONG_SCORE) out.set('min', String(s.min));
  for (const k of ['topic', 'question', 'paper', 'day', 'from', 'to'] as const) if (s[k]) out.set(k, s[k] as string);
  const text = out.toString();
  return text ? `?${text}` : '';
}

// ------------------------------------------------- what moved (page and email)

export interface DayTopic { slug: string; label: string; recent: number; before: number; trend: Trend }
export interface DayQuestion { id: string; question: string; side_a: string; side_b: string; a: number; b: number; mid: number }
export interface DayPaper { id: string; topic: string; score: number; line: string }
export interface FrontierDay { topics: DayTopic[]; questions: DayQuestion[] | null; frontier: DayPaper[]; counts: { listed: number; strong: number; frontier: number } }

const listOf = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());
const papers = (n: number) => `${n} paper${n === 1 ? '' : 's'}`;
const stop = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

export function leanText(q: Pick<DayQuestion, 'side_a' | 'side_b' | 'a' | 'b'>): string {
  if (q.a >= 3 * Math.max(1, q.b)) return `leans toward "${lower(q.side_a)}" (${q.a} to ${q.b})`;
  if (q.b >= 3 * Math.max(1, q.a)) return `leans toward "${lower(q.side_b)}" (${q.b} to ${q.a})`;
  return `is split (${q.a} to ${q.b})`;
}

export interface FrontierLine { text: string; paper?: string; question?: string; topic?: string }

// At most three plain lines on where the field stands: the topic that moved,
// the open question that moved, and the strongest new ground. Built from
// counts and stored lines, never by a model, so each one can be checked.
export function frontierLines(now: FrontierDay, prev: FrontierDay | null, skip: string[] = []): FrontierLine[] {
  const out: FrontierLine[] = [];
  const up = now.topics.filter((t) => t.trend === 'up');
  const down = now.topics.filter((t) => t.trend === 'down');
  const top = [...now.topics].sort((a, b) => b.recent - a.recent)[0];
  if (up.length) {
    const cool = down.length ? `, while ${lower(listOf(down.map((t) => t.label)))} ${down.length > 1 ? 'cool' : 'cools'}` : '';
    out.push({ text: `${listOf(up.map((t) => t.label))} ${up.length > 1 ? 'are' : 'is'} picking up: ${papers(up[0].recent).replace('paper', 'strong paper')} in two weeks${cool}.`, topic: up[0].slug });
  } else if (down.length) {
    out.push({ text: `${listOf(down.map((t) => t.label))} ${down.length > 1 ? 'are' : 'is'} cooling off. ${top ? `${top.label} still draws the most strong work.` : ''}`.trim(), topic: down[0].slug });
  } else if (top && top.recent > 0) {
    out.push({ text: `${top.label} draws the most strong work (${top.recent} papers in two weeks), and the mix of topics is steady.`, topic: top.slug });
  }

  const qs = now.questions ?? [];
  if (qs.length) {
    const before = new Map((prev?.questions ?? []).map((q) => [q.id, q]));
    const size = (q: DayQuestion) => q.a + q.b + q.mid;
    const moved = qs.map((q) => ({ q, gain: before.has(q.id) ? size(q) - size(before.get(q.id)!) : 0 })).sort((x, y) => y.gain - x.gain)[0];
    const pick = moved.gain > 0 ? moved.q : [...qs].sort((x, y) => Math.max(y.a, y.b) / Math.max(1, Math.min(y.a, y.b)) - Math.max(x.a, x.b) / Math.max(1, Math.min(x.a, x.b)))[0];
    const lead = moved.gain > 0 ? `${papers(moved.gain).replace(/^1 paper$/, 'A new paper').replace(/^(\d+) papers$/, '$1 new papers')} on an open question. ` : '';
    out.push({ text: `${lead}${pick.question} The evidence ${leanText(pick)}.`, question: pick.id });
  }

  const fresh = now.frontier.filter((p) => !skip.includes(p.id));
  if (fresh.length) {
    const n = now.counts.frontier;
    out.push({ text: `${n === 1 ? 'One paper' : `${n} papers`} this week broke new ground. The strongest: ${stop(fresh[0].line)}`, paper: fresh[0].id });
  }
  return out.slice(0, 3);
}

// Tallies for a question's papers.
export function tally(list: { side: Side }[]): { a: number; b: number; mid: number } {
  const on = (s: Side) => list.filter((p) => p.side === s).length;
  return { a: on('a'), b: on('b'), mid: on('between') };
}

// ------------------------------------------------------- how it works, in words

// ringBars: the lowest ringed score in each topic that has a ring, by topic label.
export interface MethodStats { scored: number; listed: number; strong: number; frontier: number; shareAtPick: number; first: string; topics: number; ringBars?: { label: string; score: number }[] }
export interface MethodSection { heading: string; body: string[] }
const pct = (v: number) => `${Math.round(v * 100)}%`;
const n = (v: number) => v.toLocaleString('en-US');

// Why a ringed dot can be small: the ring is judged inside each topic.
export function ringBarLine(bars: { label: string; score: number }[]): string {
  const small = 'The ring is judged inside each topic and size is not, so a small ringed dot is the leading edge of a topic where scores run low, not a weak paper.';
  if (!bars.length) return small;
  const low = Math.min(...bars.map((b) => b.score));
  const high = Math.max(...bars.map((b) => b.score));
  // Topic names carry an "and" of their own, so a long list of them is unreadable.
  const at = (score: number) => { const names = bars.filter((b) => b.score === score).map((b) => b.label); return names.length > 2 ? `${names.length} topics, ${names[0]} among them` : listOf(names); };
  const today = low === high ? `Today the ring starts at a score of ${low} in every topic.` : `Today the ring starts at a score of ${low} in ${at(low)}, and at ${high} in ${at(high)}.`;
  return `${today} ${small}`;
}

// The explainer behind the eye button. The numbers come from the constants
// above and from live counts, so the text cannot drift from the code.
export function methodSections(s: MethodStats): MethodSection[] {
  return [
    {
      heading: 'What you are looking at',
      body: [
        'Each dot is one AI research paper posted to arXiv, the site where researchers share work before it is reviewed. Rows are topics and left to right is time, by the day the paper was posted.',
        `The map holds ${n(s.listed)} papers since ${s.first}, chosen from ${n(s.scored)} that were read. Nothing here is picked or checked by a person.`,
      ],
    },
    {
      heading: 'How a paper is scored',
      body: [
        'Every weekday a model reads the title and summary of each new paper and gives it a score from 0 to 100. The question it answers is narrow on purpose: how much would someone who builds AI products at a large financial firm lose by never hearing about this paper?',
        '90 and up: people across AI will talk about it, or it should change how a team builds this month. 70 to 89: a clear, usable finding. 40 to 69: solid but small or narrow. Under 40: specialist science, theory, or minor method changes.',
        `A paper needs ${LISTED_SCORE} to be on the map, ${PICK_SCORE} to be considered for the daily brief, and ${STRONG_SCORE} to show by default. So far ${pct(s.shareAtPick)} of papers read reached ${PICK_SCORE}.`,
      ],
    },
    {
      heading: 'Size, colour and yellow',
      body: [
        `A bigger, darker dot scored higher, in five steps (${BANDS.join(', ')} and up). When a topic has a busy day its dots shrink to fit, like the dots of a printed photograph.`,
        'A yellow dot was chosen for a daily Preprint issue. A second model picks about five a day from the papers that scored 70 or more, with no more than two on one topic.',
      ],
    },
    {
      heading: 'The ring: at the frontier',
      body: [
        'A ringed paper passes three tests, all computed from stored numbers with no further model call.',
        `One: it scored ${FRONTIER_RULE.minScore} or more. Two: no more than ${Math.round((1 - FRONTIER_RULE.minStrength) * 100)}% of the papers on its own topic scored higher, because scores run higher in some topics than others. Three: it is less like earlier work than ${Math.round(FRONTIER_RULE.minNoveltyPct * 100)}% of the papers posted the same week.`,
        `That third test uses embeddings: each paper's title and summary are turned into a long list of numbers so that papers about similar things sit close together. A paper far from everything posted before it is new ground. ${n(s.frontier)} papers carry the ring today.`,
        ringBarLine(s.ringBars ?? []),
      ],
    },
    {
      heading: 'Earlier work',
      body: [
        `Choose a paper and the map draws lines to the ${EARLIER_LINKS} closest papers posted before it. These are the nearest in meaning, not papers it cites: arXiv does not publish reference lists.`,
      ],
    },
    {
      heading: 'Picking up and cooling',
      body: [
        'A topic is picking up when its share of the strong papers in the last two weeks is clearly larger than in the four weeks before. It is a share, not a count, because the number of papers posted swings by half from week to week. Small changes read as steady.',
      ],
    },
    {
      heading: 'The questions view',
      body: [
        'Some questions have good evidence on both sides. A stronger model reads each finding, writes down what it showed, then says which answer it supports. Blue dots sit above the line for one answer, orange below for the other, grey on the line for "it depends".',
        'A question is kept only with at least five papers and two on each side, and it is said to lean only when one side has three times the other.',
      ],
    },
    {
      heading: 'What this map cannot tell you',
      body: [
        'It is the frontier for people building AI products, not for all of AI. Robotics, theory and methods for training models are scored low on purpose and left off.',
        'Scores come from a summary, not the full paper, and from one inexpensive model. They cluster on round numbers, so two papers a few points apart are not meaningfully different.',
        `These are preprints: unreviewed, sometimes revised, sometimes wrong. History starts on ${s.first}, and a paper can only be compared with earlier papers this library holds.`,
      ],
    },
  ];
}
