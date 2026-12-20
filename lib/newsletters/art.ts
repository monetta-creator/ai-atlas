// PLAIN-NODE LOADABLE: the picture at the top of each newsletter, drawn from
// that issue's own data and returned as shapes or SVG. lib/newsletters/
// picture.ts turns the SVG into the PNG an email carries; the web pages draw
// the same shapes inline. Flat fills, paths, lines, rects and circles only:
// the PNG renderer supports little else.

import { packCell } from '../research/preprint/questions-core.ts';
import { EM, WORDMARKS } from './letters.ts';

export const ART_W = 600;
export const ART_H = 320;
export const BLUE = '#0b4fd6';
export const YELLOW = '#ffcf24';
export const RED = '#b3123f';
export const PINK = '#ffc2cf';
export const INK = '#1d1d1f';
export type NameKey = keyof typeof WORDMARKS;

export const nameScale = (size: number) => Number((size / EM).toFixed(5));
export const nameWidth = (key: NameKey, size: number) => (WORDMARKS[key].width * size) / EM;
const r1 = (n: number) => Number(n.toFixed(1));

const svg = (bg: string, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ART_W} ${ART_H}" width="${ART_W * 2}" height="${ART_H * 2}"><rect width="${ART_W}" height="${ART_H}" fill="${bg}"/>${inner}</svg>`;
const name = (key: NameKey, size: number, fill: string, y = 72) =>
  `<path transform="translate(22 ${y}) scale(${nameScale(size)})" d="${WORDMARKS[key].d}" fill="${fill}"/>`;

// ------------------------------------------------------- Preprint: a halftone

export interface PaperDot { score: number; position: number | null; topic: string | null } // position = its place in the brief
export interface DotLayer { d: string; width: number; color: string }
export interface DotField { layers: DotLayer[]; picks: { x: number; y: number }[]; pickWidth: number; base: number; count: number }
export interface Box { w: number; h: number; hole?: { w: number; h: number } } // hole = the corner kept clear for the name

// Where each topic prints, as fractions of the box: busiest topics get the
// room. A topic keeps its place from issue to issue, so a regular reader
// learns where to look.
const PLACES: Record<string, [number, number]> = {
  agents: [0.615, 0.55], 'agent-security': [0.79, 0.19], vision: [0.17, 0.47], 'cost-speed': [0.4, 0.68],
  evaluation: [0.765, 0.86], models: [0.875, 0.56], coding: [0.335, 0.39], governance: [0.16, 0.8],
  data: [0.05, 0.69], documents: [0.45, 0.37], voice: [0.28, 0.9], work: [0.625, 0.07],
  markets: [0.545, 0.9], 'fraud-payments': [0.945, 0.13],
};

// Every paper is one dot on a single diagonal screen. Each topic gathers
// around its own point, strongest first, and a dot's size is its score: so the
// picture is a printed halftone of the week's research.
export function paperField(papers: PaperDot[], box: Box): DotField {
  const n = papers.length;
  const hole = box.hole ?? { w: 0, h: 0 };
  const area = box.w * box.h - hole.w * hole.h;
  let step = Math.sqrt((area / Math.max(n, 1)) * (2 / Math.sqrt(3)));
  let cells: { x: number; y: number }[] = [];
  // Shrink the screen until it holds everyone.
  for (let tries = 0; tries < 60; tries += 1) {
    cells = [];
    const rowH = (step * Math.sqrt(3)) / 2;
    for (let row = 0; row * rowH < box.h + step / 2; row += 1) {
      for (let col = 0; col * step < box.w + step; col += 1) {
        const x = col * step + (row % 2 ? step / 2 : 0);
        const y = row * rowH + rowH / 2;
        if (x > box.w || y > box.h || (x < hole.w && y < hole.h)) continue;
        cells.push({ x, y });
      }
    }
    if (cells.length >= n) break;
    step *= 0.995;
  }

  const byTopic = new Map<string, PaperDot[]>();
  const rest: PaperDot[] = [];
  for (const p of papers) {
    if (p.topic && PLACES[p.topic]) byTopic.set(p.topic, [...(byTopic.get(p.topic) ?? []), p]);
    else rest.push(p);
  }
  const free = new Set(cells.keys());
  const placed: { p: PaperDot; x: number; y: number }[] = [];
  const queues = [...byTopic].map(([topic, list]) => {
    const [fx, fy] = PLACES[topic];
    const near = [...cells.keys()].map((i) => ({ i, d: (cells[i].x - fx * box.w) ** 2 + (cells[i].y - fy * box.h) ** 2 })).sort((a, b) => a.d - b.d);
    list.sort((a, b) => Number(b.position !== null) - Number(a.position !== null) || b.score - a.score);
    return { list, near, at: 0 };
  });
  // Topics take turns, so neighbours share a border instead of one eating the other.
  for (let left = true; left;) {
    left = false;
    for (const t of queues) {
      const p = t.list.shift();
      if (!p) continue;
      left = true;
      while (t.at < t.near.length && !free.has(t.near[t.at].i)) t.at += 1;
      // Two picks on one topic stand apart, so each can be seen and counted.
      const clear = (i: number) => placed.every((q) => q.p.position === null || (q.x - cells[i].x) ** 2 + (q.y - cells[i].y) ** 2 > (step * 2.9) ** 2);
      const cell = p.position === null ? t.near[t.at]?.i : t.near.find((c) => free.has(c.i) && clear(c.i))?.i ?? t.near[t.at]?.i;
      if (cell === undefined) continue;
      free.delete(cell);
      placed.push({ p, ...cells[cell] });
    }
  }
  // Papers outside every topic fill what is left, in a fixed shuffle so the
  // few with a higher score are spread about instead of bunched.
  const open = [...free].map((cell, i) => ({ cell, key: (i * 0.618034) % 1 })).sort((x, y) => x.key - y.key);
  rest.sort((x, y) => x.score - y.score).forEach((p, i) => {
    if (open[i]) placed.push({ p, ...cells[open[i].cell] });
  });

  const sizeOf = (score: number) => step * (0.17 + 0.8 * Math.max(0, Math.min(1, (score - 15) / 70)) ** 1.7);
  const bins = new Map<number, { d: string; score: number }>();
  for (const { p, x, y } of placed) {
    if (p.position !== null) continue;
    const bin = Math.max(0, Math.min(15, Math.floor(p.score / 5) - 2));
    const b = bins.get(bin) ?? { d: '', score: bin * 5 + 12 };
    b.d += `M${r1(x)} ${r1(y)}h.01`;
    bins.set(bin, b);
  }
  const picks = placed.filter((q) => q.p.position !== null).sort((a, b) => (a.p.position ?? 0) - (b.p.position ?? 0)).map((q) => ({ x: r1(q.x), y: r1(q.y) }));
  return {
    layers: [...bins].sort((a, b) => a[0] - b[0]).map(([, b]) => ({ d: b.d, width: Number(sizeOf(b.score).toFixed(2)), color: b.score >= 45 ? '#ffffff' : '#a9d2ff' })),
    picks, pickWidth: Number(Math.min(26, step * 2.15).toFixed(2)), base: Number((step * 0.34).toFixed(2)), count: placed.length,
  };
}

export function preprintArt(papers: PaperDot[]): string | null {
  if (papers.length < 50 || !papers.some((p) => p.position !== null)) return null;
  const f = paperField(papers, { w: ART_W, h: ART_H, hole: { w: 22 + nameWidth('preprint', 64) + 16, h: 94 } });
  const dots = f.layers.map((l) => `<path d="${l.d}" stroke="${l.color}" stroke-width="${l.width}" stroke-linecap="round" fill="none"/>`);
  const picks = f.picks.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${r1(f.pickWidth / 2)}" fill="${YELLOW}"/>`);
  return svg(BLUE, dots.join('') + picks.join('') + name('preprint', 64, '#ffffff'));
}

// One topic's lane of the Frontier map, for the email: a column per day, a
// dot per strong paper, larger and darker if it scored higher, the brief's
// picks in yellow. The same drawing as the Research page's chart, a little
// bolder because an email shows it smaller.
export const STRIP_DAY = 20;
export const STRIP_H = 42;
export interface StripDot { day: number; score: number; pick: boolean }
export function laneStrip(dots: StripDot[], days: number): string {
  const w = days * STRIP_DAY;
  const tones = ['#9ec3f0', '#4d92e3', BLUE];
  const radii = [3.2, 3.8, 4.5];
  const byDay = new Map<number, StripDot[]>();
  for (const d of dots) if (d.day >= 0 && d.day < days) byDay.set(d.day, [...(byDay.get(d.day) ?? []), d]);
  const plain: string[] = ['', '', ''];
  const picks: string[] = [];
  for (const [day, list] of byDay) {
    list.sort((a, b) => Number(b.pick) - Number(a.pick) || b.score - a.score);
    const cell = packCell(list.length, 4);
    list.forEach((d, i) => {
      const x = r1(day * STRIP_DAY + STRIP_DAY / 2 + cell[i].dx * 8);
      const y = r1(STRIP_H / 2 + cell[i].dy * 8);
      if (d.pick) { picks.push(`<circle cx="${x}" cy="${y}" r="5.4" fill="${YELLOW}" stroke="${INK}" stroke-width="1.3"/>`); return; }
      const band = d.score >= 85 ? 2 : d.score >= 80 ? 1 : 0;
      plain[band] += `<circle cx="${x}" cy="${y}" r="${radii[band]}"/>`;
    });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${STRIP_H}" width="${w * 2}" height="${STRIP_H * 2}"><rect width="${w}" height="${STRIP_H}" fill="#ffffff"/>` +
    plain.map((c, b) => (c ? `<g fill="${tones[b]}">${c}</g>` : '')).join('') + picks.join('') + '</svg>';
}

// ------------------------------------------- Daily Edition: the month and the day

export interface MarketLine { symbol: string; spark: number[] }
export interface Sheaf { lines: string[]; knot: { x: number; y: number }; thin: string; rays: string[] }

// A month of prices pulls into one knot at today, every line on the same
// percent scale against its latest price; the day's stories fan out the other
// side, the ones on the front as long rays. Without prices the fan stands alone.
export function sheaf(rows: MarketLine[], stories: number, front: number, box: { w: number; h: number; top: number }): Sheaf | null {
  const good = rows.filter((r) => r.spark.length >= 5 && r.spark.every((v) => Number.isFinite(v) && v > 0)).slice(0, 8);
  const hasLines = good.length >= 4;
  if (!hasLines && stories < 8) return null;
  const knot = { x: r1(box.w * (hasLines ? 0.62 : 0.2)), y: r1(box.top + (box.h - box.top) * 0.5) };
  const pct = hasLines ? good.map((r) => r.spark.map((v) => (v / r.spark[r.spark.length - 1] - 1) * 100)) : [];
  const high = Math.max(0.5, ...pct.flat());
  const low = Math.max(0.5, ...pct.flat().map((v) => -v));
  const scale = Math.min((knot.y - box.top - 6) / high, (box.h - knot.y - 14) / low);
  const lines = pct.map((p) => `M${p.map((v, k) => `${r1((k / (p.length - 1)) * knot.x)} ${r1(knot.y - v * scale)}`).join('L')}`);

  const n = Math.max(stories, front, 1);
  const reach = box.w - knot.x;
  const spread = (Math.PI / 180) * 48;
  const at = (a: number, r: number) => `${r1(knot.x + r * Math.cos(a))} ${r1(knot.y + r * Math.sin(a))}`;
  const thinEnd = Math.min(reach * 0.52, (box.h - knot.y) * 0.96);
  // A front story's ray runs to the edge of the frame and stops short of the name.
  const longEnd = (a: number) => Math.min(reach * 0.9, Math.sin(a) > 0 ? (box.h - 16 - knot.y) / Math.sin(a) : Math.sin(a) < 0 ? (box.top + 6 - knot.y) / Math.sin(a) : Infinity);
  let thin = '';
  for (let i = 0; i < n - front; i += 1) {
    const a = -spread + (2 * spread * (i + 0.5)) / Math.max(n - front, 1);
    thin += `M${at(a, thinEnd * 0.3)}L${at(a, thinEnd)}`;
  }
  const rays = Array.from({ length: front }, (_, i) => {
    const a = front === 1 ? 0 : -spread * 0.86 + (2 * spread * 0.86 * i) / (front - 1);
    return `M${at(a, thinEnd * 0.2)}L${at(a, longEnd(a))}`;
  });
  return { lines, knot, thin, rays };
}

export function editionArt(rows: MarketLine[], stories: number, front: number): string | null {
  const s = sheaf(rows, stories, front, { w: ART_W, h: ART_H, top: 92 });
  if (!s) return null;
  const stroke = (d: string, w: number, color = INK) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round"/>`;
  return svg(YELLOW, [
    stroke(s.thin, 1.1),
    ...s.rays.map((d) => stroke(d, 11, YELLOW) + stroke(d, 6)),
    ...s.lines.map((d) => stroke(d, 9, YELLOW) + stroke(d, 4.5)),
    `<circle cx="${s.knot.x}" cy="${s.knot.y}" r="9" fill="${INK}"/>`,
    name('edition', 60, INK, 68),
  ].join(''));
}

// --------------------------------------- Savant: judgments standing on sources

export interface Standing { chance: number; confidence: string; grades: string[] } // chance: 0 to 100, the middle of its word's band
export interface Table { x: number; w: number; y: number; h: number; legs: { x: number; w: number }[] }

const SLAB: Record<string, number> = { low: 6, moderate: 20, high: 34 };
const LEG: Record<string, number> = { A: 14, B: 7, C: 2.5, D: 1.5 };

// Each judgment is a slab on legs: higher is more likely, thicker is surer,
// and the legs are the sources it rests on, wider for a better one.
export function tables(judgments: Standing[], box: { w: number; h: number; top: number }): Table[] {
  const set = judgments.filter((j) => j.grades.length > 0).slice(0, 7);
  if (!set.length) return [];
  const gap = 12;
  const raw = set.map((j) => j.grades.reduce((t, g) => t + (LEG[g] ?? 2.5), 0) + gap * (j.grades.length - 1) + 18);
  const between = 22;
  const scale = Math.min(1.5, (box.w - 48 - between * (set.length - 1)) / raw.reduce((a, b) => a + b, 0));
  const extra = (box.w - 48 - raw.reduce((a, b) => a + b, 0) * scale) / Math.max(set.length - 1, 1);
  let x = 24;
  return set.map((j, i) => {
    const w = raw[i] * scale;
    const y = box.h - (box.h - box.top) * (0.1 + 0.9 * Math.min(1, j.chance / 88));
    let lx = x + 9 * scale;
    const legs = j.grades.map((g) => {
      const leg = { x: r1(lx), w: r1((LEG[g] ?? 2.5) * scale) };
      lx += ((LEG[g] ?? 2.5) + gap) * scale;
      return leg;
    });
    const t = { x: r1(x), w: r1(w), y: r1(y), h: SLAB[j.confidence] ?? 12, legs };
    x += w + Math.min(extra, 60);
    return t;
  });
}

export function savantArt(judgments: Standing[]): string | null {
  const set = tables(judgments, { w: ART_W, h: ART_H, top: 104 });
  if (set.length < 2) return null;
  const shapes = set.map((t) =>
    t.legs.map((l) => `<rect x="${l.x}" y="${t.y}" width="${l.w}" height="${r1(ART_H - t.y)}" fill="${PINK}"/>`).join('') +
    `<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" fill="#ffffff"/>`);
  return svg(RED, shapes.join('') + name('savant', 64, '#ffffff'));
}
