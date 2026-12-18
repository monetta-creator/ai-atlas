import type { CSSProperties } from 'react';
import { asCompare, type Compare } from '@/lib/newsletters/compare-core';

// The two percentages a story compares, as bars on one scale.
export function CompareBars({ compare }: { compare: Compare | null | undefined }) {
  const c = asCompare(compare);
  if (!c) return null;
  return (
    <ul className="nl-bars">
      {[c.a, c.b].map((s) => (
        <li key={s.label}><span><b>{s.value}%</b>{s.label}</span><i aria-hidden="true" style={{ '--v': s.value } as CSSProperties} /></li>
      ))}
    </ul>
  );
}
