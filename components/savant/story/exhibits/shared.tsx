'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

// Shared plumbing for the story's charts: the container's measured width
// (charts draw at real pixels so text never scales), the series palette
// (marks take the raw lens hues; text takes their -text variants), and a
// nice-number axis.

export function useWidth<T extends HTMLElement>(initial = 720): [RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const width = Math.round(entries[0]?.contentRect.width ?? 0);
      if (width > 0) setW(width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export const PALETTE = [
  { mark: 'var(--accent)', text: 'var(--accent-text)' },
  { mark: 'var(--siglens-market)', text: 'var(--siglens-market-text)' },
  { mark: 'var(--siglens-geopolitics)', text: 'var(--siglens-geopolitics-text)' },
  { mark: 'var(--siglens-labor)', text: 'var(--siglens-labor-text)' },
  { mark: 'var(--siglens-regulatory)', text: 'var(--siglens-regulatory-text)' },
  { mark: 'var(--siglens-society)', text: 'var(--siglens-society-text)' },
];

// Round ticks that always cover [min, max]: the smallest round step that
// spans the range in at most count + 1 intervals.
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) return [min];
  const mag = Math.pow(10, Math.floor(Math.log10((max - min) / count)));
  for (const m of [1, 2, 2.5, 5, 10, 20, 25, 50]) {
    const step = m * mag;
    const lo = Math.floor(min / step + 1e-9) * step;
    const hi = Math.ceil(max / step - 1e-9) * step;
    if ((hi - lo) / step <= count + 1 + 1e-9) {
      const out: number[] = [];
      for (let v = lo; v <= hi + step * 0.001; v += step) out.push(Math.round(v * 1e6) / 1e6);
      return out;
    }
  }
  return [min, max];
}

export function fmtNum(v: number): string {
  const a = Math.abs(v);
  if (a >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (a >= 100) return String(Math.round(v));
  if (a >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}
