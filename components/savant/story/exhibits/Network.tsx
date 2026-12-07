'use client';

import { useState } from 'react';
import Cite from '../Cite';
import { useWidth } from './shared';

// Who is connected to whom. Nodes sit in columns by group (companies,
// vehicles and products, investors and lenders, regulators, people), in a
// fixed order, so the layout is the same on every render. Hovering or
// focusing a node lights its links and prints their labels; the rest dims.
// Under 560px the diagram becomes a list of each node's links.

type Group = 'company' | 'lab' | 'regulator' | 'investor' | 'person' | 'product' | 'other';
interface N { id: string; label: string; group: Group }
interface E { from: string; to: string; label: string; source?: string }

const ORDER: Group[] = ['company', 'lab', 'product', 'investor', 'person', 'regulator', 'other'];
const GROUP_LABEL: Record<Group, string> = {
  company: 'Companies', lab: 'Labs', product: 'Vehicles and products', investor: 'Investors and lenders',
  person: 'People', regulator: 'Regulators', other: 'Other',
};

export default function Network({ nodes, edges, nums, title }: { nodes: N[]; edges: E[]; nums: Record<string, number>; title: string }) {
  const [ref, width] = useWidth<HTMLDivElement>(760);
  const [hot, setHot] = useState<string | null>(null);
  const groups = ORDER.filter((g) => nodes.some((n) => n.group === g));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const narrow = width < 560;

  if (narrow) {
    return (
      <div className="sv2-net sv2-net--list" ref={ref}>
        {nodes.map((n) => {
          const mine = edges.filter((e) => e.from === n.id);
          if (!mine.length) return null;
          return (
            <div key={n.id} className="sv2-net__item">
              <p className="sv2-net__from"><span className="sv2-net__dot" data-group={n.group} aria-hidden="true" />{n.label}</p>
              <ul>
                {mine.map((e, i) => (
                  <li key={i}><span className="sv2-net__rel">{e.label}</span> {byId.get(e.to)?.label ?? e.to}{e.source && nums[e.source] ? <> <Cite id={e.source} n={nums[e.source]} /></> : null}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    );
  }

  const colW = width / groups.length;
  const counts = groups.map((g) => nodes.filter((n) => n.group === g).length);
  const rows = Math.max(...counts, 1);
  const rowH = 56;
  const h = 44 + rows * rowH + 8;
  const pos = new Map<string, { x: number; y: number; col: number }>();
  groups.forEach((g, ci) => {
    const list = nodes.filter((n) => n.group === g);
    const offset = ((rows - list.length) * rowH) / 2;
    list.forEach((n, ri) => pos.set(n.id, { x: colW * ci + colW / 2, y: 44 + offset + ri * rowH + rowH / 2, col: ci }));
  });
  const linked = (e: E) => hot !== null && (e.from === hot || e.to === hot);
  const near = new Set(edges.filter(linked).flatMap((e) => [e.from, e.to]));

  return (
    <div className="sv2-net" ref={ref} data-hot={hot ? '' : undefined}>
      <svg width={width} height={h} role="img" aria-label={`${title}. ${nodes.length} parties and ${edges.length} links.`}>
        {groups.map((g, ci) => (
          <text key={g} x={colW * ci + colW / 2} y={18} textAnchor="middle" className="sv2-net__group">{GROUP_LABEL[g]}</text>
        ))}
        {edges.map((e, i) => {
          const a = pos.get(e.from); const b = pos.get(e.to);
          if (!a || !b) return null;
          const mx = (a.x + b.x) / 2;
          const d = `M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
          const on = linked(e);
          return (
            <g key={i} className="sv2-net__edge" data-on={on ? '' : undefined}>
              <path d={d} />
              {on && (
                <g transform={`translate(${mx},${(a.y + b.y) / 2})`}>
                  <rect x={-e.label.length * 3.4 - 8} y={-11} width={e.label.length * 6.8 + 16} height={20} rx={6} className="sv2-net__tagbg" />
                  <text textAnchor="middle" y={4} className="sv2-net__tag">{e.label}</text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
      {nodes.map((n) => {
        const p = pos.get(n.id);
        if (!p) return null;
        return (
          <button
            key={n.id}
            type="button"
            className="sv2-net__node"
            data-group={n.group}
            data-on={hot === n.id ? '' : undefined}
            data-near={near.has(n.id) && hot !== n.id ? '' : undefined}
            style={{ left: p.x, top: p.y, maxWidth: Math.max(90, colW - 16) }}
            onMouseEnter={() => setHot(n.id)}
            onMouseLeave={() => setHot(null)}
            onFocus={() => setHot(n.id)}
            onBlur={() => setHot(null)}
            aria-label={`${n.label}: ${edges.filter((e) => e.from === n.id || e.to === n.id).map((e) => `${e.label} ${e.from === n.id ? byId.get(e.to)?.label : byId.get(e.from)?.label}`).join('; ') || 'no links'}`}
          >
            {n.label}
          </button>
        );
      })}
    </div>
  );
}
