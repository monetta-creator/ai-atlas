import type { CSSProperties } from 'react';
import { BLUE, INK, PINK, RED, sheaf, tables, YELLOW, type DotField, type MarketLine, type NameKey, type Standing } from '@/lib/newsletters/art';
import { EM, WORDMARKS } from '@/lib/newsletters/letters';

// The newsletters' pictures on the web: the same shapes the emails carry
// (lib/newsletters/art.ts), drawn inline so they can move once when the page
// opens. The motion lives in app/styles/newsletters.css; every picture is
// complete without it. All decorative: the caption beside each says what it
// shows, and the page lists the same facts in words.

// A publication's name in its own lettering. The heading that uses it carries
// the words for screen readers.
export function NameMark({ name, className }: { name: NameKey; className?: string }) {
  const w = WORDMARKS[name];
  const left = EM * 0.02;
  return (
    <svg className={className} viewBox={`${-left} ${-EM * 0.76} ${w.width + left} ${EM * 1.0}`} aria-hidden="true" focusable="false" fill="currentColor">
      <path d={w.d} />
    </svg>
  );
}

export const FIELD_BOX = { w: 660, h: 250 };

// Every paper starts as the same small dot, then swells to its score; the
// brief's picks light up last, in reading order.
export function FieldPicture({ field, on, onPick, box = FIELD_BOX }: { field: DotField; on?: number; onPick?: (i: number) => void; box?: { w: number; h: number } }) {
  return (
    <svg className="nl-field" viewBox={`0 0 ${box.w} ${box.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" style={{ '--from': `${field.base}px` } as CSSProperties}>
      {field.layers.map((l) => <path key={l.width} d={l.d} fill="none" stroke={l.color} strokeWidth={l.width} strokeLinecap="round" />)}
      {field.picks.map((p, i) => (
        <circle key={i} className="nl-pick" data-on={i === on ? '' : undefined} cx={p.x} cy={p.y} r={field.pickWidth / 2} fill={YELLOW} style={{ '--i': i } as CSSProperties} onClick={onPick && (() => onPick(i))} />
      ))}
    </svg>
  );
}

export function SheafSvg({ rows, stories, front, box, className }: { rows: MarketLine[]; stories: number; front: number; box: { w: number; h: number; top: number }; className?: string }) {
  const s = sheaf(rows, stories, front, box);
  if (!s) return null;
  return (
    <svg className={className} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true" focusable="false" fill="none" strokeLinejoin="round">
      <g className="nl-fan" style={{ transformOrigin: `${s.knot.x}px ${s.knot.y}px` }}>
        <path d={s.thin} stroke={INK} strokeWidth="1.1" />
        {s.rays.map((d) => <g key={d}><path d={d} stroke={YELLOW} strokeWidth="11" /><path d={d} stroke={INK} strokeWidth="6" /></g>)}
      </g>
      {s.lines.map((d) => <g key={d} className="nl-month"><path d={d} pathLength={1} stroke={YELLOW} strokeWidth="9" /><path d={d} pathLength={1} stroke={INK} strokeWidth="4.5" /></g>)}
      <circle cx={s.knot.x} cy={s.knot.y} r="9" fill={INK} />
    </svg>
  );
}

// The Daily Edition's banner: the month draws itself to today, then the day's
// stories open out of it.
export function EditionBanner({ rows, stories, front, caption }: { rows: MarketLine[]; stories: number; front: number; caption: string }) {
  if (!sheaf(rows, stories, front, { w: 600, h: 320, top: 92 })) return null;
  return (
    <figure className="nl-banner">
      <div className="nl-banner__art" style={{ background: YELLOW, color: INK }}>
        <NameMark name="edition" className="nl-banner__name" />
        <SheafSvg className="nl-wide" rows={rows} stories={stories} front={front} box={{ w: 1120, h: 320, top: 70 }} />
        <SheafSvg className="nl-narrow" rows={rows} stories={stories} front={front} box={{ w: 600, h: 320, top: 92 }} />
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

// Savant's hero: the sources rise, and each judgment settles on the ones that
// hold it up.
export function StandingPicture({ judgments, className, box = { w: 560, h: 420, top: 40 } }: { judgments: Standing[]; className?: string; box?: { w: number; h: number; top: number } }) {
  const set = tables(judgments, box);
  if (set.length < 2) return null;
  return (
    <svg className={className} viewBox={`0 0 ${box.w} ${box.h}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
      {set.map((t, i) => (
        <g key={i} style={{ '--i': i } as CSSProperties}>
          {t.legs.map((l, k) => <rect key={k} className="nl-leg" x={l.x} y={t.y} width={l.w} height={box.h - t.y} fill={PINK} />)}
          <rect className="nl-slab" x={t.x} y={t.y} width={t.w} height={t.h} fill="#fff" />
        </g>
      ))}
    </svg>
  );
}

export const PAPER_BLUE = BLUE;
export const SAVANT_RED = RED;
