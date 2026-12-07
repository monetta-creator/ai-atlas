'use client';

import { useState } from 'react';
import Cite from '../Cite';
import { fmtNum } from './shared';

// One measure, one unit, horizontal bars. Hover or focus a row for its
// exact value and source; highlighted items take the accent, the rest a
// neutral fill. Labels and values are text, so the bar length is an echo.

interface Item { label: string; value: number; source: string; highlight?: boolean }

export default function Bars({ measure, unit, items, nums }: { measure: string; unit: string; items: Item[]; nums: Record<string, number> }) {
  const [hot, setHot] = useState<number | null>(null);
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1e-9);
  return (
    <div className="sv2-bars" onMouseLeave={() => setHot(null)}>
      <p className="sv2-bars__measure">{measure}{unit ? <span>, {unit}</span> : null}</p>
      <ol className="sv2-bars__list">
        {items.map((it, i) => (
          <li
            key={i}
            className="sv2-bars__row"
            data-hot={hot === i ? '' : undefined}
            data-hl={it.highlight ? '' : undefined}
            tabIndex={0}
            onMouseEnter={() => setHot(i)}
            onFocus={() => setHot(i)}
            onBlur={() => setHot(null)}
            aria-label={`${it.label}: ${fmtNum(it.value)} ${unit}`}
          >
            <span className="sv2-bars__label">{it.label}</span>
            <span className="sv2-bars__track" aria-hidden="true">
              <span className="sv2-bars__bar" style={{ width: `${Math.max(1.5, (Math.abs(it.value) / max) * 100)}%` }} />
            </span>
            <span className="sv2-bars__value">
              {fmtNum(it.value)}<span className="sv2-bars__unit"> {unit}</span>
              {nums[it.source] ? <> <Cite id={it.source} n={nums[it.source]} /></> : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
