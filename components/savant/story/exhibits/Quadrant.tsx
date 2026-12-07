'use client';

import { useState } from 'react';
import Cite from '../Cite';
import { useWidth } from './shared';

// Savant's assessment on two axes, labeled as an assessment. Each point is a
// button: hover or focus shows its note in a card beside it. When the labels
// would collide (or the plot is phone-narrow) the dots carry numbers and a
// key under the plot carries the labels, notes and sources.

interface P { label: string; x: number; y: number; note?: string; source?: string }

export default function Quadrant({ x, y, points, nums, title }: {
  x: { low: string; high: string }; y: { low: string; high: string }; points: P[]; nums: Record<string, number>; title: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(720);
  const [hot, setHot] = useState<number | null>(null);
  const h = Math.round(Math.min(420, Math.max(260, width * 0.56)));
  const pad = 28;
  const at = (p: P) => ({ left: pad + p.x * (width - pad * 2), top: pad + (1 - p.y) * (h - pad * 2) });
  const cur = hot !== null ? points[hot] : null;
  const cp = cur ? at(cur) : null;

  // Estimated label boxes (dot + label), flipped left near the right edge.
  const boxes = points.map((p) => {
    const q = at(p);
    const w = p.label.length * 6.6 + 34;
    const flip = q.left + w > width - 6;
    const l = flip ? q.left - w + 8 : q.left - 8;
    return { flip, l, r: l + w, t: q.top - 12, b: q.top + 12 };
  });
  const collide = boxes.some((a, i) => boxes.some((b, j) => j > i && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b));
  const numbered = width < 560 || collide;

  return (
    <div className="sv2-quad" ref={ref}>
      <div className="sv2-quad__plot" style={{ height: h }} role="group" aria-label={`${title}. Savant's assessment, ${points.length} points. Across: ${x.low} to ${x.high}. Up: ${y.low} to ${y.high}.`}>
        <span className="sv2-quad__h" aria-hidden="true" />
        <span className="sv2-quad__v" aria-hidden="true" />
        <span className="sv2-quad__ylab sv2-quad__ylab--hi">{y.high}</span>
        <span className="sv2-quad__ylab sv2-quad__ylab--lo">{y.low}</span>
        {points.map((p, i) => {
          const q = at(p);
          const flip = !numbered && boxes[i].flip;
          return (
            <button
              key={i}
              type="button"
              className="sv2-quad__pt"
              data-on={hot === i ? '' : undefined}
              data-flip={flip ? '' : undefined}
              style={{ left: q.left, top: q.top }}
              onMouseEnter={() => setHot(i)}
              onMouseLeave={() => setHot(null)}
              onFocus={() => setHot(i)}
              onBlur={() => setHot(null)}
              aria-label={`${p.label}${p.note ? `: ${p.note}` : ''}`}
            >
              <span className="sv2-quad__dot" aria-hidden="true">{numbered ? i + 1 : null}</span>
              {!numbered && <span className="sv2-quad__label">{p.label}</span>}
            </button>
          );
        })}
        {cur && cp && (
          <div className="sv2-tip sv2-quad__tip" role="status" style={{ left: Math.min(Math.max(cp.left - 110, 4), width - 228), top: cp.top > h / 2 ? cp.top - 96 : cp.top + 18 }}>
            <p className="sv2-tip__head">{cur.label}</p>
            {cur.note && <p className="sv2-tip__note">{cur.note}{cur.source && nums[cur.source] ? <> <Cite id={cur.source} n={nums[cur.source]} /></> : null}</p>}
          </div>
        )}
      </div>
      <p className="sv2-quad__axis" aria-hidden="true"><span>&larr; {x.low}</span><span>{x.high} &rarr;</span></p>
      {numbered && (
        <ol className="sv2-quad__key" onMouseLeave={() => setHot(null)}>
          {points.map((p, i) => (
            <li key={i} data-on={hot === i ? '' : undefined} onMouseEnter={() => setHot(i)}>
              <span className="sv2-quad__keyn" aria-hidden="true">{i + 1}</span>
              <span className="sv2-quad__keytext">
                <strong>{p.label}</strong>
                {p.note && <> {p.note}</>}
                {p.source && nums[p.source] ? <> <Cite id={p.source} n={nums[p.source]} /></> : null}
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="sv2-quad__tag">Savant&rsquo;s assessment, not measured data</p>
    </div>
  );
}
