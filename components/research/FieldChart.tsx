'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type MouseEvent } from 'react';
import { packCell, type Trend } from '@/lib/research/preprint/questions-core';

// [paper id, day index, score, plain line]
export type Dot = [string, number, number, string];
export interface Lane { slug: string; label: string; about: string; recent: number; trend: Trend; points: string[]; dots: Dot[] }

const CELL = 20;   // one day, in drawing units
const H = 34;      // one lane
const PITCH = 5.6;
const TREND: Record<Trend, string> = { up: 'picking up', down: 'cooling', steady: '' };

const band = (score: number) => (score >= 85 ? 2 : score >= 80 ? 1 : 0);
const RADIUS = [2.2, 2.6, 3.1];

function place(dots: Dot[]) {
  const byDay = new Map<number, Dot[]>();
  for (const d of dots) byDay.set(d[1], [...(byDay.get(d[1]) ?? []), d]);
  return [...byDay].flatMap(([day, list]) => {
    const cell = packCell(list.length);
    return [...list].sort((a, b) => b[2] - a[2]).map((d, i) => ({
      id: d[0], day, score: d[2], line: d[3],
      x: day * CELL + CELL / 2 + cell[i].dx * PITCH, y: H / 2 + cell[i].dy * PITCH,
    }));
  });
}
type Placed = ReturnType<typeof place>[number];

// Circles as one path per strength, so eight hundred dots are forty elements.
const circles = (ps: Placed[], r: number) =>
  ps.map((p) => `M${(p.x - r).toFixed(1)} ${p.y.toFixed(1)}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`).join('');

// Every strong paper of the month, a lane per topic and a column per day.
// Pointing at the lane finds the nearest dot; choosing a topic shows what is
// known about it. Each lane's papers are also listed on its topic page.
export default function FieldChart({ lanes, days, ticks, today, dates }: {
  lanes: Lane[]; days: number; ticks: { at: number; label: string }[]; today: string[]; dates: string[];
}) {
  const router = useRouter();
  const placed = useMemo(() => lanes.map((l) => place(l.dots)), [lanes]);
  const ringed = useMemo(() => new Set(today), [today]);
  const [open, setOpen] = useState(() => Math.max(0, lanes.findIndex((l) => l.trend === 'up')));
  const [hot, setHot] = useState<{ lane: number; p: Placed } | null>(null);
  const W = days * CELL;

  function nearest(e: MouseEvent<SVGSVGElement>, lane: number): Placed | null {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    const y = ((e.clientY - box.top) / box.height) * H;
    let best: Placed | null = null;
    let bestD = 26 * 26;
    for (const p of placed[lane]) {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) { best = p; bestD = d; }
    }
    return best;
  }

  const sel = lanes[open];
  return (
    <div className="rh-field">
      <div className="rh-field__chart">
        {lanes.map((l, i) => {
          const tip = hot?.lane === i ? hot.p : null;
          return (
            <div key={l.slug} className="rh-lane" data-on={i === open ? '' : undefined}>
              <button type="button" className="rh-lane__name" aria-pressed={i === open} onClick={() => setOpen(i)}>{l.label}</button>
              <div className="rh-lane__plot">
                <svg
                  viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${l.label}: ${l.dots.length} strong papers in ${days} days`}
                  onPointerMove={(e) => { const p = nearest(e, i); setHot(p ? { lane: i, p } : null); }}
                  onPointerLeave={() => setHot(null)}
                  onClick={(e) => { const p = tip ?? nearest(e, i); if (p) router.push(`/research/${p.id}`); }} // a tap has no hover first
                  style={tip ? { cursor: 'pointer' } : undefined}
                >
                  {RADIUS.map((r, b) => <path key={b} className="rh-dots" data-band={b} d={circles(placed[i].filter((p) => band(p.score) === b && !ringed.has(p.id)), r)} />)}
                  {placed[i].filter((p) => ringed.has(p.id)).map((p) => <circle key={p.id} className="rh-dots__today" cx={p.x} cy={p.y} r={5} />)}
                  {tip && <circle className="rh-dots__hot" cx={tip.x} cy={tip.y} r={5.5} />}
                </svg>
                {tip && (
                  <div className="rh-tip" role="status" style={{ left: `${(tip.x / W) * 100}%` }} data-edge={tip.x > W * 0.62 ? 'right' : tip.x < W * 0.2 ? 'left' : undefined}>
                    <b>{tip.line}</b><span>{dates[tip.day]}</span>
                  </div>
                )}
              </div>
              <span className="rh-lane__count" data-trend={l.trend}>{l.dots.length}{TREND[l.trend] && <small>{TREND[l.trend]}</small>}</span>
            </div>
          );
        })}
        <div className="rh-lane rh-lane--axis" aria-hidden="true">
          <span />
          <div className="rh-lane__plot">{ticks.map((t) => <span key={t.label} style={{ left: `${((t.at + 0.5) / days) * 100}%` }}>{t.label}</span>)}</div>
          <span />
        </div>
        <p className="rh-field__key">Each dot is a paper. Bigger, bolder dots scored higher, and the yellow ones are in today&rsquo;s brief. Point at one to read it, or choose a topic. <Link href="/research/frontier">Open the full map</Link></p>
      </div>
      {sel && (
        <aside className="rh-know" aria-live="polite">
          <h3>{sel.label}</h3>
          <p className="rh-know__count">{sel.recent} strong papers in two weeks</p>
          {sel.points.length > 0
            ? <ul className="pp-points">{sel.points.map((p) => <li key={p}>{p}</li>)}</ul>
            : <p>{sel.about}</p>}
          <Link href={`/research/topics/${sel.slug}`} className="btn btn--sm">Open {sel.label}</Link>
        </aside>
      )}
    </div>
  );
}
