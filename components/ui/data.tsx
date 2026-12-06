// Kit data and record primitives (Native, 2026-12-06). Server-safe.
// Colour never carries meaning alone: tallies print their counts, directions
// print a glyph and a word, confidence prints its word beside the meter.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');
const nf = new Intl.NumberFormat('en-US');
export const fmtCount = (n: number) => nf.format(n);

// A figure over its label.
export function Stat({ figure, label, keyTone }: { figure: ReactNode; label: ReactNode; keyTone?: 'supports' | 'contradicts' | 'neutral' }) {
  return (
    <div className="stat">
      <span className="stat__figure">{typeof figure === 'number' ? fmtCount(figure) : figure}</span>
      <span className="stat__label">{keyTone && <i className={`key key--${keyTone}`} aria-hidden="true" />}{label}</span>
    </div>
  );
}

// Supports / contradicts / neutral, with the counts always beside the bar.
export function Tally({ supports, contradicts, neutral = 0, compact, labels = ['Supporting', 'Contradicting', 'Neutral'] }: {
  supports: number; contradicts: number; neutral?: number; compact?: boolean; labels?: [string, string, string];
}) {
  const total = supports + contradicts + neutral;
  const seg = (n: number, tone: string) => (n > 0 ? <span className={`tally__seg tally__seg--${tone}`} style={{ flexGrow: n }} /> : null);
  return (
    <div className="tally">
      <div className="tally__bar" role="img" aria-label={`${supports} ${labels[0].toLowerCase()}, ${contradicts} ${labels[1].toLowerCase()}, ${neutral} ${labels[2].toLowerCase()}`}>
        {total === 0 ? <span className="tally__seg tally__seg--neutral" style={{ flexGrow: 1, opacity: 0.25 }} /> : <>{seg(supports, 'supports')}{seg(contradicts, 'contradicts')}{seg(neutral, 'neutral')}</>}
      </div>
      {!compact && (
        <dl className="tally__legend">
          <div><dt><i className="key key--supports" aria-hidden="true" />{labels[0]}</dt><dd>{fmtCount(supports)}</dd></div>
          <div><dt><i className="key key--contradicts" aria-hidden="true" />{labels[1]}</dt><dd>{fmtCount(contradicts)}</dd></div>
          <div><dt><i className="key key--neutral" aria-hidden="true" />{labels[2]}</dt><dd>{fmtCount(neutral)}</dd></div>
        </dl>
      )}
    </div>
  );
}

// The B borrow: a tally small enough to sit inline after a claim citation.
export function InlineTally({ supports, contradicts }: { supports: number; contradicts: number }) {
  return (
    <span className="tally-inline" aria-label={`${supports} supporting, ${contradicts} contradicting`}>
      <span className="tally-inline__s">{supports}<span aria-hidden="true">▲</span></span>
      <span className="tally-inline__c">{contradicts}<span aria-hidden="true">▼</span></span>
    </span>
  );
}

export type Direction = 'supports' | 'contradicts' | 'neutral';
const DIR: Record<Direction, { icon: IconName; word: string }> = {
  supports: { icon: 'plusC', word: 'Supports' },
  contradicts: { icon: 'minusC', word: 'Contradicts' },
  neutral: { icon: 'equalC', word: 'Neutral' },
};
export function Dir({ direction, children }: { direction: Direction; children?: ReactNode }) {
  const d = DIR[direction] ?? DIR.neutral;
  return <span className={`dir dir--${direction}`}><Icon name={d.icon} size={14} />{children ?? d.word}</span>;
}

// Confidence as its word with a four-step meter (thin, contested, leaning,
// settled). The word is the value; the meter only echoes it.
const STEPS: Record<string, number> = { thin: 1, contested: 2, leaning: 3, settled: 4 };
export function Meter({ label }: { label: string | null | undefined }) {
  if (!label) return null;
  const n = STEPS[label.toLowerCase()] ?? 0;
  return (
    <span className="meter">
      <span className="meter__steps" aria-hidden="true">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= n ? 'on' : undefined} />)}</span>
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </span>
  );
}

// A sparkline from a series; the last point is marked.
export function Spark({ values, label, width = 72, height = 20 }: { values: number[]; label: string; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 4) + 2, height - 2 - ((v - min) / span) * (height - 4)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}>
      <path d={d} /><circle cx={lx} cy={ly} r="2" />
    </svg>
  );
}

// ---- Lists ----
export function List({ children, label }: { children: ReactNode; label?: string }) {
  return <div className="list" role={label ? 'list' : undefined} aria-label={label}>{children}</div>;
}
// A row: leading icon or mark, a title with an optional meta line, a trailing slot.
export function Row({ href, icon, title, meta, end, selected, onClick, className }: {
  href?: string; icon?: IconName | ReactNode; title: ReactNode; meta?: ReactNode; end?: ReactNode; selected?: boolean; onClick?: () => void; className?: string;
}) {
  const lead = typeof icon === 'string' ? <Icon name={icon as IconName} /> : icon;
  const body = (
    <>
      {lead}
      <span className="row__main">
        <span className="row__title">{title}</span>
        {meta && <span className="row__meta">{meta}</span>}
      </span>
      {end && <span className="row__end">{end}</span>}
    </>
  );
  const cls = cx('row', className);
  if (href) return <Link href={href} className={cls} aria-current={selected ? 'true' : undefined}>{body}</Link>;
  if (onClick) return <button type="button" className={cls} onClick={onClick} aria-current={selected ? 'true' : undefined}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

// A record summary: kind and code, a title, a body.
export function Record({ kind, icon, code, title, children, href }: { kind: string; icon?: IconName; code?: string; title: ReactNode; children?: ReactNode; href?: string }) {
  const head = (
    <div className="record__head">
      <span className="record__kind">{icon && <Icon name={icon} size={14} />}{kind}</span>
      {code && <span className="record__code">{code}</span>}
    </div>
  );
  return (
    <div className="record">
      {head}
      <div className="record__title">{href ? <Link href={href}>{title}</Link> : title}</div>
      {children && <div className="record__body">{children}</div>}
    </div>
  );
}

// ---- Documents and blocks ----
export function Callout({ label, icon = 'flag', children }: { label: ReactNode; icon?: IconName; children: ReactNode }) {
  return (
    <div className="callout">
      <div className="callout__label"><Icon name={icon} size={14} />{label}</div>
      {children}
    </div>
  );
}

// A generated block inside an answer or a panel: a titled well.
export function AnswerBlock({ kind, title, sub, aside, children, foot }: { kind?: 'chart' | 'table'; title: ReactNode; sub?: ReactNode; aside?: ReactNode; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className={cx('answer-block', kind && `answer-block--${kind}`)}>
      <header className="answer-block__head">
        <div><h3 className="answer-block__title">{title}</h3>{sub && <p className="answer-block__sub">{sub}</p>}</div>
        {aside}
      </header>
      {children}
      {foot && <div className="answer-block__foot">{foot}</div>}
    </section>
  );
}

// A section of a record page: a heading with an optional quiet count.
export function DocSection({ title, count, children, id }: { title: ReactNode; count?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="document__section" id={id}>
      <h2 className="t-17">{title}{count !== undefined && <small>{count}</small>}</h2>
      {children}
    </section>
  );
}
