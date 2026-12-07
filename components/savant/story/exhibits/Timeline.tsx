'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { dateLabel } from '@/lib/format';
import Cite from '../Cite';

// A dated sequence: a horizontal track with one stop per event, placed by
// date (nudged apart when two fall close), and a detail card for the
// selected stop. Hover, focus, the arrow keys (focus follows) and dragging
// along the track all move the selection. On phones the CSS swaps the track
// for a vertical list.

interface Ev { date: string; title: string; detail?: string; source?: string }

function ms(date: string): number {
  const [y, m = '01', d = '01'] = date.split('-');
  return Date.UTC(Number(y), Number(m) - 1, Number(d));
}

function positions(events: Ev[]): number[] {
  const t = events.map((e) => ms(e.date));
  const lo = Math.min(...t);
  const hi = Math.max(...t);
  const raw = t.map((x) => (hi > lo ? (x - lo) / (hi - lo) : 0.5));
  const gap = Math.min(0.12, 0.8 / Math.max(1, events.length - 1));
  const out = [...raw];
  for (let i = 1; i < out.length; i++) if (out[i] - out[i - 1] < gap) out[i] = out[i - 1] + gap;
  const over = out[out.length - 1] - 1;
  if (over > 0) for (let i = out.length - 1; i >= 0; i--) {
    out[i] = Math.min(out[i], i === out.length - 1 ? 1 : out[i + 1] - gap);
  }
  return out.map((x) => Math.max(0, Math.min(1, x)));
}

export default function Timeline({ events, nums }: { events: Ev[]; nums: Record<string, number> }) {
  const sorted = [...events].sort((a, b) => ms(a.date) - ms(b.date));
  const pos = positions(sorted);
  const [sel, setSel] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const cur = sorted[sel];
  const go = (i: number) => {
    const next = Math.max(0, Math.min(sorted.length - 1, i));
    setSel(next);
    track.current?.querySelectorAll<HTMLButtonElement>('.sv2-tl__stop')[next]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(sel + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(sel - 1); }
    if (e.key === 'Home') { e.preventDefault(); go(0); }
    if (e.key === 'End') { e.preventDefault(); go(sorted.length - 1); }
  };
  // Drag along the track: the nearest stop to the pointer is selected.
  const nearest = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = (e.clientX - r.left) / r.width;
    let best = 0;
    pos.forEach((p, i) => { if (Math.abs(p - f) < Math.abs(pos[best] - f)) best = i; });
    setSel(best);
  };
  if (!sorted.length) return null;
  return (
    <div className="sv2-tl">
      <p className="sv2-tl__hint" aria-hidden="true">Drag along the line, or use the arrow keys</p>
      <div
        className="sv2-tl__track"
        ref={track}
        role="group"
        aria-label="Timeline"
        onKeyDown={onKey}
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); nearest(e); }}
        onPointerMove={(e) => { if (dragging.current) nearest(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
      >
        <div className="sv2-tl__line" aria-hidden="true">
          <span className="sv2-tl__fill" style={{ width: `${pos[sel] * 100}%` }} />
        </div>
        {sorted.map((ev, i) => (
          <button
            key={i}
            type="button"
            className="sv2-tl__stop"
            style={{ left: `${pos[i] * 100}%` }}
            data-on={i === sel ? '' : undefined}
            data-past={i < sel ? '' : undefined}
            aria-pressed={i === sel}
            aria-label={`${dateLabel(ev.date) ?? ev.date}: ${ev.title}`}
            onMouseEnter={() => setSel(i)}
            onFocus={() => setSel(i)}
            onClick={() => setSel(i)}
          >
            <span className="sv2-tl__dot" aria-hidden="true" />
            <span className="sv2-tl__date" aria-hidden="true">{dateLabel(ev.date) ?? ev.date}</span>
          </button>
        ))}
      </div>
      <div className="sv2-tl__card" aria-live="polite">
        <p className="sv2-tl__when">{dateLabel(cur.date) ?? cur.date} <span>· {sel + 1} of {sorted.length}</span></p>
        <p className="sv2-tl__title">{cur.title}{cur.source && nums[cur.source] ? <> <Cite id={cur.source} n={nums[cur.source]} /></> : null}</p>
        {cur.detail && <p className="sv2-tl__detail">{cur.detail}</p>}
      </div>
      <ol className="sv2-tl__list">
        {sorted.map((ev, i) => (
          <li key={i}>
            <span className="sv2-tl__ldate">{dateLabel(ev.date) ?? ev.date}</span>
            <span className="sv2-tl__ltitle">{ev.title}{ev.source && nums[ev.source] ? <> <Cite id={ev.source} n={nums[ev.source]} /></> : null}</span>
            {ev.detail && <span className="sv2-tl__ldetail">{ev.detail}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
