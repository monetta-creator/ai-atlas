// PLAIN-NODE LOADABLE: the picture at the top of each newsletter, drawn from
// that day's own data and returned as SVG. lib/newsletters/picture.ts turns it
// into the PNG an email carries; the Research page draws the same dots inline.

import { CAPS, EM, WORDMARKS } from './letters.ts';

export const ART_W = 600;
export const ART_H = 300;
// The same dots as a wide strip, for the top of the Research page.
export const PANE_ART = { w: 1120, h: 210, cx: 876, cy: 105, r: 280 };
export const BLUE = '#0b4fd6';
export const YELLOW = '#ffcf24';
const INK = '#1d1d1f';

const svg = (bg: string, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ART_W} ${ART_H}" width="${ART_W * 2}" height="${ART_H * 2}"><rect width="${ART_W}" height="${ART_H}" fill="${bg}"/>${inner}</svg>`;

const wordmark = (key: keyof typeof WORDMARKS, size: number, fill: string) =>
  `<path transform="translate(24 270) scale(${(size / EM).toFixed(5)})" d="${WORDMARKS[key].d}" fill="${fill}"/>`;

function label(s: string, x: number, y: number, size: number, fill: string): string {
  let at = 0;
  const letters = [...s.toUpperCase()].flatMap((c) => {
    const g = CAPS[c];
    if (!g) return [];
    const out = `<path transform="translate(${at} 0)" d="${g[1]}"/>`;
    at += g[0] + EM * 0.02;
    return [out];
  });
  return `<g transform="translate(${x} ${y}) scale(${(size / EM).toFixed(5)})" fill="${fill}">${letters.join('')}</g>`;
}

// ------------------------------------------------------- Preprint: the papers

export interface PaperDot { score: number; position: number | null } // position = its place in the brief
export interface DotLayer { d: string; width: number; tone: 'top' | 'strong' | 'kept' | 'rest' }
export interface DotField { layers: DotLayer[]; picks: { x: number; y: number }[]; pickWidth: number }

const CORE = 22; // turns left empty at the centre, where the day's picks sit

// One dot per paper, the strongest at the centre and the rest spiralling out
// (a sunflower head: each dot turns by the golden angle). The spread is set by
// how many papers there were, so a quiet week is a looser flower.
export function paperDots(papers: PaperDot[], box: { cx: number; cy: number; r: number; w: number; h: number }): DotField {
  const picks = papers.filter((p) => p.position !== null);
  const rest = papers.filter((p) => p.position === null).sort((a, b) => b.score - a.score);
  const step = Math.min(box.r / Math.sqrt(Math.max(rest.length, 1) + CORE), box.r / 22);
  const turn = Math.PI * (3 - Math.sqrt(5));
  const at: Record<DotLayer['tone'], string[]> = { rest: [], kept: [], strong: [], top: [] };
  const put = (tone: DotLayer['tone'], x: number, y: number) => {
    if (x > -4 && y > -4 && x < box.w + 4 && y < box.h + 4) at[tone].push(`M${x.toFixed(1)} ${y.toFixed(1)}h.01`);
  };
  rest.forEach((p, i) => {
    const r = step * Math.sqrt(i + CORE);
    const a = (i + CORE) * turn;
    put(p.score >= 75 ? 'top' : p.score >= 70 ? 'strong' : p.score >= 55 ? 'kept' : 'rest', box.cx + r * Math.cos(a), box.cy + r * Math.sin(a));
  });
  const size = { rest: 0.5, kept: 0.68, strong: 0.86, top: 0.98 };
  const round = (n: number) => Number(n.toFixed(2));
  return {
    layers: (['rest', 'kept', 'strong', 'top'] as const)
      .filter((tone) => at[tone].length)
      .map((tone) => ({ tone, width: round(step * size[tone]), d: at[tone].join('') })),
    // The picks sit in a ring, in reading order, clockwise from the top.
    picks: picks.map((_, i) => {
      const a = -Math.PI / 2 + (i / picks.length) * 2 * Math.PI;
      const r = picks.length > 1 ? step * 2.5 : 0;
      return { x: round(box.cx + r * Math.cos(a)), y: round(box.cy + r * Math.sin(a)) };
    }),
    pickWidth: round(step * 2.2),
  };
}

export const DOT_TONES: Record<DotLayer['tone'], { color: string; opacity: number }> = {
  rest: { color: '#ffffff', opacity: 0.3 },
  kept: { color: '#ffffff', opacity: 0.55 },
  strong: { color: '#a9d2ff', opacity: 1 },
  top: { color: '#ffffff', opacity: 1 },
};

export function preprintArt(papers: PaperDot[]): string | null {
  if (papers.length < 50 || !papers.some((p) => p.position !== null)) return null;
  const field = paperDots(papers, { cx: 428, cy: 138, r: 250, w: ART_W, h: ART_H });
  const dots = field.layers.map((l) => `<path d="${l.d}" stroke="${DOT_TONES[l.tone].color}" stroke-opacity="${DOT_TONES[l.tone].opacity}" stroke-width="${l.width}" stroke-linecap="round" fill="none"/>`);
  const picks = field.picks.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${field.pickWidth / 2}" fill="${YELLOW}"/>`);
  return svg(BLUE, dots.join('') + picks.join('') + wordmark('preprint', 68, '#ffffff'));
}

// ---------------------------------------------- Daily Edition: the AI trade

export interface MarketLine { symbol: string; spark: number[] }

// A month of closes for each stock or fund, all on one percent scale. Every
// line is drawn against its latest price, so it ends level with its own label.
export function editionArt(rows: MarketLine[]): string | null {
  const lines = rows.filter((r) => r.spark.length >= 5 && r.spark.every((v) => Number.isFinite(v) && v > 0)).slice(0, 8);
  if (lines.length < 4) return null;
  const pct = lines.map((r) => r.spark.map((v) => (v / r.spark[r.spark.length - 1] - 1) * 100));
  const right = 522;
  const top = 50;
  const gap = 156 / (lines.length - 1);
  // The largest scale that keeps every line inside the picture.
  const scale = Math.min(6, ...pct.flatMap((p, i) => [
    (top + i * gap - 10) / Math.max(0.1, ...p),
    (218 - top - i * gap + (lines.length - 1 - i) * 4) / Math.max(0.1, ...p.map((v) => -v)),
  ]));
  const body = pct.map((p, i) => {
    const base = top + i * gap;
    const pts = p.map((v, k) => `${((k / (p.length - 1)) * right).toFixed(1)} ${(base - v * scale).toFixed(1)}`);
    return `<path d="M${pts.join('L')}V${ART_H}H0Z" fill="${YELLOW}"/><path d="M${pts.join('L')}" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
  });
  const ends = lines.map((r, i) => {
    const y = top + i * gap;
    return `<path d="M${right} ${y}h.01" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>${label(r.symbol, right + 12, y + 4.4, 12, INK)}`;
  });
  return svg(YELLOW, `${body.join('')}<rect y="222" width="${ART_W}" height="78" fill="${YELLOW}"/>${ends.join('')}${wordmark('edition', 58, INK)}`);
}
