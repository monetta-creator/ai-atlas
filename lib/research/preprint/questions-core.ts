// The rules behind "What the research is arguing about" and the field chart.
// PURE, no imports: the engine, the page and scripts/test-preprint.mjs load it.

export type Side = 'a' | 'b' | 'between';
export interface QuestionPaper { paper_id: string; side: Side; why: string }

export const MIN_PAPERS = 5;
export const MAX_PAPERS = 16;
export const MAX_QUESTIONS = 5;

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const tidy = (v: unknown) => String(v ?? '').replace(/\s*\u2014\s*/g, ', ').replace(/\s+/g, ' ').trim();

// An argument needs at least two papers on each side. Ten against none is a
// finding and belongs on a topic page; one against one, with the rest saying
// it depends, is not yet a question anyone is arguing about.
export function isOpen(papers: { side: Side }[]): boolean {
  const on = (s: Side) => papers.filter((p) => p.side === s).length;
  return papers.length >= MIN_PAPERS && on('a') >= 2 && on('b') >= 2;
}

// Where the papers fall, in words. Counting papers is a crude scale, so the
// label only leans when it is three to one or more.
export function leanOf(papers: { side: Side }[]): 'a' | 'b' | 'split' {
  const a = papers.filter((p) => p.side === 'a').length;
  const b = papers.filter((p) => p.side === 'b').length;
  if (a >= 3 * Math.max(1, b)) return 'a';
  if (b >= 3 * Math.max(1, a)) return 'b';
  return 'split';
}

export interface QuestionText { question: string; side_a: string; side_b: string }

export function cleanQuestion(raw: Partial<Record<keyof QuestionText, unknown>>): QuestionText | null {
  const q = tidy(raw.question).replace(/\?*$/, '?');
  const label = (v: unknown) => { const s = tidy(v).replace(/[.!?]+$/, ''); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
  const out = { question: q ? q[0].toUpperCase() + q.slice(1) : '', side_a: label(raw.side_a), side_b: label(raw.side_b) };
  const ok = words(out.question) >= 4 && words(out.question) <= 16 && words(out.side_a) >= 1 && words(out.side_a) <= 7
    && words(out.side_b) >= 1 && words(out.side_b) <= 7 && out.side_a.toLowerCase() !== out.side_b.toLowerCase();
  return ok ? out : null;
}

// The judge answers by index. Unknown indexes, repeats and empty reasons go;
// a lopsided list is trimmed evenly so the smaller side is never squeezed out.
export function cleanPlacements(raw: { i?: number; side?: string; why?: string }[] | undefined, ids: string[]): QuestionPaper[] {
  const seen = new Set<string>();
  const all = (Array.isArray(raw) ? raw : []).flatMap((r): QuestionPaper[] => {
    const id = ids[r.i ?? -1];
    const why = tidy(r.why);
    if (!id || seen.has(id) || !['a', 'b', 'between'].includes(r.side ?? '') || words(why) < 3) return [];
    seen.add(id);
    return [{ paper_id: id, side: r.side as Side, why: /[.!?]$/.test(why) ? why : `${why}.` }];
  });
  if (all.length <= MAX_PAPERS) return all;
  const by: Record<Side, QuestionPaper[]> = { a: [], b: [], between: [] };
  for (const p of all) by[p.side].push(p);
  const keep = new Set<string>();
  for (let n = 0; keep.size < MAX_PAPERS; n++) {
    for (const s of ['a', 'b', 'between'] as const) if (by[s][n] && keep.size < MAX_PAPERS) keep.add(by[s][n].paper_id);
  }
  return all.filter((p) => keep.has(p.paper_id));
}

// ---------------------------------------------------------------- the field

export type Trend = 'up' | 'down' | 'steady';

// Is a topic taking a bigger share of the strong papers than it did? A share,
// because arXiv's own volume swings by half from week to week; a z-test,
// because small topics bounce. Below 1.64 (95%, one-sided) it reads steady.
export function trendOf(recent: number, recentAll: number, before: number, beforeAll: number): Trend {
  if (recentAll < 30 || beforeAll < 30 || recent + before < 12) return 'steady';
  const p1 = recent / recentAll;
  const p0 = before / beforeAll;
  const p = (recent + before) / (recentAll + beforeAll);
  const se = Math.sqrt(p * (1 - p) * (1 / recentAll + 1 / beforeAll));
  const z = se ? (p1 - p0) / se : 0;
  return z > 1.64 ? 'up' : z < -1.64 ? 'down' : 'steady';
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// The chart's title states what it shows. With no real movement it says who
// is biggest instead of inventing a trend.
export function fieldHeadline(topics: { label: string; trend: Trend; recent: number }[]): string {
  const up = topics.filter((t) => t.trend === 'up').map((t) => t.label);
  const down = topics.filter((t) => t.trend === 'down').map((t) => t.label);
  const lower = (xs: string[]) => list(xs).replace(/^./, (c) => c.toUpperCase());
  if (up.length && down.length) return `${lower(up)} ${up.length > 1 ? 'are' : 'is'} picking up while ${list(down).replace(/^./, (c) => c.toLowerCase())} ${down.length > 1 ? 'cool' : 'cools'}`;
  if (up.length) return `${lower(up)} ${up.length > 1 ? 'are' : 'is'} picking up`;
  if (down.length) return `${lower(down)} ${down.length > 1 ? 'are' : 'is'} cooling off`;
  const top = [...topics].sort((a, b) => b.recent - a.recent)[0];
  return top ? `${top.label} draws the most strong work, and the mix is steady` : 'The field this month';
}

// Dots for one topic and one day, packed into a centred column that widens
// when the day is busy. Returns offsets from the cell's centre, in pitches.
export function packCell(n: number, rows = 5): { dx: number; dy: number }[] {
  const cols = Math.ceil(n / rows);
  return Array.from({ length: n }, (_, i) => {
    const col = Math.floor(i / rows);
    const inCol = col === cols - 1 ? n - rows * (cols - 1) : rows;
    const row = i % rows;
    // Centre-out, so the first (strongest) dot sits on the lane's midline.
    const step = row === 0 ? 0 : (row % 2 ? 1 : -1) * Math.ceil(row / 2);
    const shift = inCol % 2 === 0 ? -0.5 : 0;
    return { dx: col - (cols - 1) / 2, dy: step + shift };
  });
}
