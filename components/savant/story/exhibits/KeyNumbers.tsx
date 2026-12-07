'use client';

import { useEffect, useRef, useState } from 'react';
import Cite from '../Cite';

// Large figures that count up once when they first scroll into view (never
// under Reduce Motion, never when already on screen at load). The server
// render shows the final values, so print and no-script readers see them.

interface Item { value: string; label: string; source: string }

function split(value: string): { pre: string; num: number; dec: number; post: string } | null {
  const m = value.match(/^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/);
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const dec = m[2].includes('.') ? m[2].split('.')[1].length : 0;
  return { pre: m[1], num: n, dec, post: m[3] };
}

function show(value: string, t: number): string {
  const p = split(value);
  if (!p || t >= 1) return value;
  const v = p.num * t;
  const s = p.dec ? v.toFixed(p.dec) : Math.round(v).toLocaleString('en-US');
  return `${p.pre}${s}${p.post}`;
}

export default function KeyNumbers({ items, nums }: { items: Item[]; nums: Record<string, number> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let armed = false;
    let frame = 0;
    const io = new IntersectionObserver((entries) => {
      const e = entries[0];
      if (!e) return;
      if (!armed) {
        armed = true;
        if (e.isIntersecting) { io.disconnect(); return; }   // on screen at load: no animation
        setT(0);
        return;
      }
      if (e.isIntersecting) {
        io.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const k = Math.min(1, (now - start) / 900);
          setT(1 - Math.pow(1 - k, 3));
          if (k < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, []);

  return (
    <div ref={ref} className="sv2-keys" data-count={items.length}>
      {items.map((it, i) => (
        <div key={i} className="sv2-key">
          <p className="sv2-key__value" aria-label={it.value}><span aria-hidden="true">{show(it.value, t)}</span></p>
          <p className="sv2-key__label">{it.label}{nums[it.source] ? <> <Cite id={it.source} n={nums[it.source]} /></> : null}</p>
        </div>
      ))}
    </div>
  );
}
