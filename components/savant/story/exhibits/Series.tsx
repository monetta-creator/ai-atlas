'use client';

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import Cite from '../Cite';
import { PALETTE, fmtNum, niceTicks, useWidth } from './shared';

// A line chart over a warehouse series (the server resolved the numbers; the
// model never typed them). Drawn at the container's real width. Hover, touch
// or arrow keys move a crosshair that reads every visible series at that
// point; the legend toggles series (one always stays on). A visually hidden
// table carries the same numbers for screen readers.

interface S { name: string; points: { x: string; y: number }[] }

export default function Series({ resolved, nums, title }: {
  resolved: { unit: string; source: string; series: S[] };
  nums: Record<string, number>;
  title: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>(720);
  const [off, setOff] = useState<string[]>([]);
  const [hot, setHot] = useState<number | null>(null);
  const series = resolved.series.filter((s) => s.points.length);
  const xs = series[0]?.points.map((p) => p.x) ?? [];
  const visible = series.filter((s) => !off.includes(s.name));
  const ys = visible.flatMap((s) => s.points.map((p) => p.y));
  const yMin = Math.min(0, ...ys);
  const yMax = Math.max(...ys, 1);
  const ticks = niceTicks(yMin, yMax, 4);
  const top = ticks[ticks.length - 1];
  const bottom = ticks[0];

  const h = width < 480 ? 220 : 280;
  const pad = { l: 44, r: width < 480 ? 14 : 24, t: 14, b: 30 };
  const pw = Math.max(40, width - pad.l - pad.r);
  const ph = h - pad.t - pad.b;
  const xAt = (i: number) => pad.l + (xs.length > 1 ? (i / (xs.length - 1)) * pw : pw / 2);
  const yAt = (v: number) => pad.t + ph - ((v - bottom) / (top - bottom || 1)) * ph;

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    setHot(Math.max(0, Math.min(xs.length - 1, Math.round(fx * (xs.length - 1)))));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setHot((v) => Math.min(xs.length - 1, (v ?? -1) + 1)); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); setHot((v) => Math.max(0, (v ?? xs.length) - 1)); }
    if (e.key === 'Escape') setHot(null);
  };
  const toggle = (name: string) => setOff((o) => (o.includes(name) ? o.filter((x) => x !== name) : visible.length > 1 ? [...o, name] : o));
  const labelEvery = Math.max(1, Math.ceil(xs.length / Math.max(2, Math.floor(pw / 80))));
  const tipLeft = hot !== null ? Math.min(Math.max(xAt(hot) - 80, 4), width - 168) : 0;

  return (
    <div className="sv2-series" ref={ref}>
      <div className="sv2-legend" role="group" aria-label="Series">
        {series.map((s, i) => (
          <button key={s.name} type="button" className="sv2-legend__item" aria-pressed={!off.includes(s.name)} onClick={() => toggle(s.name)}>
            <span className="sv2-legend__swatch" style={{ background: PALETTE[i % PALETTE.length].mark }} aria-hidden="true" />
            {s.name}
          </button>
        ))}
        <span className="sv2-legend__unit">{resolved.unit}{nums[resolved.source] ? <> <Cite id={resolved.source} n={nums[resolved.source]} /></> : null}</span>
      </div>
      <div className="sv2-series__plot">
        <svg width={width} height={h} role="img" aria-label={`${title}. Line chart, ${series.length} series, ${xs[0]} to ${xs[xs.length - 1]}.`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={width - pad.r} y1={yAt(t)} y2={yAt(t)} className="sv2-grid" />
              <text x={pad.l - 8} y={yAt(t) + 4} className="sv2-axis" textAnchor="end">{fmtNum(t)}</text>
            </g>
          ))}
          {xs.map((x, i) => (i % labelEvery === 0 || i === xs.length - 1 ? (
            <text key={x} x={xAt(i)} y={h - 8} className="sv2-axis" textAnchor={i === 0 ? 'start' : i === xs.length - 1 ? 'end' : 'middle'}>{x}</text>
          ) : null))}
          {series.map((s, si) => off.includes(s.name) ? null : (
            <g key={s.name} style={{ color: PALETTE[si % PALETTE.length].mark }}>
              <path className="sv2-line" d={s.points.map((p, i) => `${i ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(p.y).toFixed(1)}`).join(' ')} />
              <circle className="sv2-line__end" cx={xAt(s.points.length - 1)} cy={yAt(s.points[s.points.length - 1].y)} r={3.5} />
              {hot !== null && s.points[hot] && <circle className="sv2-line__hot" cx={xAt(hot)} cy={yAt(s.points[hot].y)} r={4.5} />}
            </g>
          ))}
          {hot !== null && <line className="sv2-cross" x1={xAt(hot)} x2={xAt(hot)} y1={pad.t} y2={pad.t + ph} />}
          <rect
            className="sv2-hit" x={pad.l} y={pad.t} width={pw} height={ph} tabIndex={0}
            aria-label="Chart: use the arrow keys to read values"
            onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHot(null)} onKeyDown={onKey} onBlur={() => setHot(null)}
          />
        </svg>
        {hot !== null && (
          <div className="sv2-tip" style={{ left: tipLeft, top: 8 }} role="status">
            <p className="sv2-tip__head">{xs[hot]}</p>
            {series.map((s, si) => off.includes(s.name) || !s.points[hot] ? null : (
              <p key={s.name} className="sv2-tip__row">
                <span className="sv2-legend__swatch" style={{ background: PALETTE[si % PALETTE.length].mark }} aria-hidden="true" />
                <span className="sv2-tip__name">{s.name}</span>
                <span className="sv2-tip__val">{fmtNum(s.points[hot].y)} {resolved.unit}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="sv2-sr">
      <table>
        <caption>{title}</caption>
        <thead><tr><th>Period</th>{series.map((s) => <th key={s.name}>{s.name} ({resolved.unit})</th>)}</tr></thead>
        <tbody>{xs.map((x, i) => <tr key={x}><td>{x}</td>{series.map((s) => <td key={s.name}>{s.points[i]?.y ?? ''}</td>)}</tr>)}</tbody>
      </table>
      </div>
    </div>
  );
}
