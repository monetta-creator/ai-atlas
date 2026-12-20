import {
  BAND_SIZE, FLAG_BRIEF, FLAG_FRONTIER, bandOf, cellLayout, levelOf, type Level, type Lens, type View, type WeekDot, type WireDot,
} from '@/lib/research/frontier/core';

// The Frontier map's canvas. Plain functions over plain data: React holds the
// state, this file paints it and reports what can be pointed at.

export interface Palette { bands: string[]; yellow: string; ink: string; sideA: string; sideB: string; sideMid: string; line: string; bg: string }

// One thing on the canvas a pointer can find.
export interface Hit { kind: 'paper' | 'week'; id: string; x: number; y: number; r: number; lane: number; day: number; dot?: WireDot; week?: WeekDot }

export interface QuestionDot { id: string; day: number; side: 'a' | 'b' | 'between'; line: string }

export interface Scene {
  w: number; laneH: number; dotH: number; view: View; lens: Lens; // dotH: the part of a lane the dots use (the rest is the label)
  laneOf: number[];                       // topic index -> lane row (-1 = not shown)
  cells: Map<string, WireDot[]>;          // `${lane}:${day}` -> that day's papers, strongest first
  weeks: WeekDot[]; weekMax: number;
  questions: QuestionDot[][];             // one list per question lane
  emph: ((d: WireDot) => boolean) | null; // when set, everything else fades
  selected: string | null; hover: string | null;
  links: { id: string; day: number; topic: number }[]; // papers joined to the selected one
  palette: Palette;
}

export function readPalette(el: Element): Palette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    bands: [0, 1, 2, 3, 4].map((i) => v(`--fr-b${i}`, '#4d92e3')),
    yellow: v('--fr-yellow', '#ffcf24'), ink: v('--fr-ink', '#1d1d1f'), sideA: v('--fr-a', '#2a78d6'), sideB: v('--fr-b', '#d9691e'),
    sideMid: v('--fr-mid', '#8e8e93'), line: v('--fr-line', 'rgba(0,0,0,0.12)'), bg: v('--fr-bg', '#ffffff'),
  };
}

const TAU = Math.PI * 2;
const disc = (p: Path2D, x: number, y: number, r: number) => { p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); };

export function index(dots: WireDot[], laneOf: number[]): Map<string, WireDot[]> {
  const cells = new Map<string, WireDot[]>();
  for (const d of dots) {
    const lane = laneOf[d[3]];
    if (lane < 0) continue;
    const key = `${lane}:${d[1]}`;
    const list = cells.get(key);
    if (list) list.push(d); else cells.set(key, [d]);
  }
  // Picks first, then by score: the strongest sits on the lane's midline.
  for (const list of cells.values()) list.sort((a, b) => (b[4] & FLAG_BRIEF) - (a[4] & FLAG_BRIEF) || b[2] - a[2]);
  return cells;
}

export const pxPerDay = (w: number, v: View) => w / Math.max(v.to - v.from, 0.001);
export const levelFor = (w: number, v: View): Level => levelOf(pxPerDay(w, v));

function paintTopics(ctx: CanvasRenderingContext2D, s: Scene, hits: Hit[]) {
  const ppd = pxPerDay(s.w, s.view);
  const lanes = Math.max(0, ...s.laneOf) + 1;
  const strong: Path2D[] = s.palette.bands.map(() => new Path2D());
  const faint: Path2D[] = s.palette.bands.map(() => new Path2D());
  const special: Hit[] = [];
  const d0 = Math.floor(s.view.from) - 1;
  const d1 = Math.ceil(s.view.to) + 1;
  for (let lane = 0; lane < lanes; lane += 1) {
    const mid = lane * s.laneH + s.dotH / 2;
    for (let day = d0; day <= d1; day += 1) {
      const list = s.cells.get(`${lane}:${day}`);
      if (!list) continue;
      const cell = cellLayout(list.length, ppd, s.dotH);
      const cx = (day + 0.5 - s.view.from) * ppd;
      list.forEach((d, i) => {
        const x = cx + cell.at[i].dx * cell.pitch;
        const y = mid + cell.at[i].dy * cell.pitch;
        const band = bandOf(d[2]);
        const r = Math.max(0.8, cell.r * BAND_SIZE[band]);
        const hit: Hit = { kind: 'paper', id: d[0], x, y, r, lane, day, dot: d };
        hits.push(hit);
        const lit = !s.emph || s.emph(d);
        if (lit && (d[4] & (FLAG_BRIEF | FLAG_FRONTIER))) special.push(hit);
        if (!(lit && (d[4] & FLAG_BRIEF))) disc(lit ? strong[band] : faint[band], x, y, r);
      });
    }
  }
  ctx.globalAlpha = 0.16;
  faint.forEach((p, b) => { ctx.fillStyle = s.palette.bands[b]; ctx.fill(p); });
  ctx.globalAlpha = 1;
  strong.forEach((p, b) => { ctx.fillStyle = s.palette.bands[b]; ctx.fill(p); });
  for (const h of special) {
    const flags = h.dot![4];
    if (flags & FLAG_BRIEF) {
      const r = Math.max(h.r * 1.25, Math.min(3.3, h.r + 1.3));
      ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, TAU);
      ctx.fillStyle = s.palette.yellow; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = s.palette.ink; ctx.stroke();
      h.r = r;
    }
    if (flags & FLAG_FRONTIER) {
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r + Math.max(1.3, Math.min(2.1, h.r * 0.8)), 0, TAU);
      ctx.lineWidth = h.r < 2.2 ? 0.8 : 1; ctx.strokeStyle = s.palette.ink; ctx.stroke();
    }
  }
}

function paintWeeks(ctx: CanvasRenderingContext2D, s: Scene, hits: Hit[]) {
  const ppd = pxPerDay(s.w, s.view);
  const most = Math.min(s.laneH * 0.46, ppd * 7 * 0.47);
  for (const w of s.weeks) {
    const lane = s.laneOf[w.topic];
    if (lane < 0) continue;
    const x = (w.week * 7 + 3.5 - s.view.from) * ppd;
    if (x < -most || x > s.w + most) continue;
    const y = lane * s.laneH + s.laneH / 2;
    const r = Math.max(1.4, most * Math.sqrt(w.n / Math.max(1, s.weekMax)));
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = s.palette.bands[bandOf(w.mean)]; ctx.fill();
    if (w.frontier) { ctx.beginPath(); ctx.arc(x, y, r + 2.2, 0, TAU); ctx.lineWidth = 1.1; ctx.strokeStyle = s.palette.ink; ctx.stroke(); }
    if (w.brief) {
      ctx.beginPath(); ctx.arc(x + r * 0.72, y - r * 0.72, 2.6, 0, TAU);
      ctx.fillStyle = s.palette.yellow; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = s.palette.ink; ctx.stroke();
    }
    hits.push({ kind: 'week', id: `${w.topic}:${w.week}`, x, y, r, lane, day: w.week * 7, week: w });
  }
}

// One lane per open question: its papers by day, above the line for the first
// answer, below it for the second, on it for "it depends".
function paintQuestions(ctx: CanvasRenderingContext2D, s: Scene, hits: Hit[]) {
  const ppd = pxPerDay(s.w, s.view);
  const r = Math.min(Math.max(ppd * 0.16, 3.2), 6.5);
  const pitch = r * 2.4;
  s.questions.forEach((list, lane) => {
    const mid = lane * s.laneH + s.laneH / 2;
    ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(s.w, mid); ctx.lineWidth = 1; ctx.strokeStyle = s.palette.line; ctx.stroke();
    const stack = new Map<string, number>();
    for (const p of list) {
      const key = `${p.day}:${p.side}`;
      const k = stack.get(key) ?? 0;
      stack.set(key, k + 1);
      const x = (p.day + 0.5 - s.view.from) * ppd + (p.side === 'between' ? k * pitch : 0);
      const y = p.side === 'a' ? mid - (k + 1) * pitch : p.side === 'b' ? mid + (k + 1) * pitch : mid;
      if (x < -20 || x > s.w + 20) continue;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = p.side === 'a' ? s.palette.sideA : p.side === 'b' ? s.palette.sideB : s.palette.sideMid;
      ctx.fill();
      hits.push({ kind: 'paper', id: p.id, x, y, r, lane, day: p.day, dot: [p.id, p.day, 0, -1, 0, p.line] });
    }
  });
}

// Paint the scene and return everything a pointer can find, in paint order.
export function paint(canvas: HTMLCanvasElement, s: Scene, height: number): Hit[] {
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
  const W = Math.round(s.w * ratio);
  const H = Math.round(height * ratio);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  const hits: Hit[] = [];
  if (!ctx) return hits;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, s.w, height);
  if (s.lens === 'questions') paintQuestions(ctx, s, hits);
  else if (levelFor(s.w, s.view) === 'far') paintWeeks(ctx, s, hits);
  else paintTopics(ctx, s, hits);

  const by = new Map(hits.map((h) => [h.id, h]));
  const sel = s.selected ? by.get(s.selected) : undefined;
  // Lines to the nearest earlier (and later) work, when it is on screen.
  if (sel) {
    ctx.lineWidth = 1.1; ctx.strokeStyle = s.palette.ink; ctx.globalAlpha = 0.55;
    for (const link of s.links) {
      // A linked paper below the score bar is not on the map: it is drawn
      // hollow on its topic's lane so the line still has somewhere to land.
      let to = by.get(link.id);
      if (!to) {
        const lane = s.lens === 'topics' ? s.laneOf[link.topic] ?? -1 : -1;
        const x = (link.day + 0.5 - s.view.from) * pxPerDay(s.w, s.view);
        if (lane < 0 || x < 0 || x > s.w) continue;
        to = { kind: 'paper', id: link.id, x, y: lane * s.laneH + s.dotH / 2, r: 3, lane, day: link.day, dot: [link.id, link.day, 0, link.topic, 0, ''] };
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(to.x, to.y, to.r, 0, TAU); ctx.fillStyle = s.palette.bg; ctx.fill();
        ctx.globalAlpha = 0.55;
        hits.push(to);
      }
      const lift = Math.min(60, 12 + Math.abs(to.x - sel.x) * 0.18) * (to.y <= sel.y ? -1 : 1);
      ctx.beginPath(); ctx.moveTo(sel.x, sel.y);
      ctx.quadraticCurveTo((sel.x + to.x) / 2, (sel.y + to.y) / 2 + lift, to.x, to.y);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(to.x, to.y, to.r + 3, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(sel.x, sel.y, sel.r + 4.5, 0, TAU);
    ctx.lineWidth = 2; ctx.strokeStyle = s.palette.ink; ctx.stroke();
  }
  const hov = s.hover && s.hover !== s.selected ? by.get(s.hover) : undefined;
  if (hov) {
    ctx.beginPath(); ctx.arc(hov.x, hov.y, hov.r + 3.5, 0, TAU);
    ctx.lineWidth = 1.5; ctx.strokeStyle = s.palette.ink; ctx.stroke();
  }
  return hits;
}

// The nearest thing to a point, within reach.
export function nearest(hits: Hit[], x: number, y: number, reach = 16): Hit | null {
  let best: Hit | null = null;
  let bestD = Infinity;
  for (const h of hits) {
    const d = Math.hypot(h.x - x, h.y - y) - h.r;
    if (d < reach && d < bestD) { best = h; bestD = d; }
  }
  return best;
}

// The strip under the map: papers per day across the whole record, with the
// issue days marked. Painted once per data change.
export function paintStrip(canvas: HTMLCanvasElement, w: number, h: number, total: number, perDay: number[], issueDays: number[], palette: Palette) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const step = w / Math.max(total, 1);
  const max = Math.max(1, ...perDay);
  ctx.fillStyle = palette.bands[2];
  for (let d = 0; d < total; d += 1) {
    const v = perDay[d] ?? 0;
    if (!v) continue;
    const bar = Math.max(1.5, (h - 10) * (v / max));
    ctx.fillRect(d * step + 0.5, h - bar, Math.max(1, step - 1), bar);
  }
  ctx.fillStyle = palette.yellow;
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 0.75;
  for (const d of issueDays) {
    ctx.beginPath(); ctx.arc((d + 0.5) * step, 4, 2.6, 0, TAU); ctx.fill(); ctx.stroke();
  }
}
