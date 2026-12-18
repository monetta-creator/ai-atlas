'use client';

import Link from 'next/link';
import { useRef, useState, type KeyboardEvent } from 'react';
import { DOT_TONES, PANE_ART, type DotField } from '@/lib/newsletters/art';
import { topicHref, topicLabel } from '@/lib/research/preprint/topics';

export interface PaneItem {
  paper_id: string; headline: string; takeaway: string; why: string; but: string;
  topics: string[]; links: { label: string; url: string }[];
  question: { id: string; text: string } | null;
}

// Today's Preprint as a reading pane under the same picture the email opens
// with: one dot per paper, the brief's five in yellow. Choosing a headline
// marks its dot. Every item is in the page from the start; narrow screens
// show them one after another instead of switching.
export default function ReadingPane({ items, date, strap, art }: { items: PaneItem[]; date: string; strap: string; art: DotField | null }) {
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKey(e: KeyboardEvent) {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : step ? (at + step + items.length) % items.length : null;
    if (to === null) return;
    e.preventDefault();
    setAt(to);
    tabs.current[to]?.focus();
  }

  return (
    <section className="rh-pane" aria-label="Today's Preprint">
      <div className="rh-pane__top">
        {art && (
          <svg className="rh-pane__art" viewBox={`0 0 ${PANE_ART.w} ${PANE_ART.h}`} preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
            {art.layers.map((l) => (
              <path key={l.tone} d={l.d} fill="none" stroke={DOT_TONES[l.tone].color} strokeOpacity={DOT_TONES[l.tone].opacity} strokeWidth={l.width} strokeLinecap="round" />
            ))}
            {art.picks.map((p, i) => (
              <circle key={i} className="rh-pick" data-on={i === at ? '' : undefined} cx={p.x} cy={p.y} r={art.pickWidth / 2} onClick={() => setAt(i)} />
            ))}
          </svg>
        )}
        <h2 className="rh-pane__name">Preprint</h2>
        <p className="rh-pane__date">{date}</p>
        <p className="rh-pane__strap">{strap}</p>
      </div>
      <div className="rh-pane__list" role="tablist" aria-orientation="vertical" aria-label="Today's papers" onKeyDown={onKey}>
        {items.map((it, i) => (
          <button
            key={it.paper_id} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`pane-tab-${i}`}
            aria-selected={i === at} aria-controls={`pane-${i}`} tabIndex={i === at ? 0 : -1}
            className="rh-pane__tab" onClick={() => setAt(i)}
          >
            {it.headline}
          </button>
        ))}
      </div>
      <div className="rh-pane__sheet">
        {items.map((it, i) => (
          <article key={it.paper_id} id={`pane-${i}`} role="tabpanel" aria-labelledby={`pane-tab-${i}`} className="rh-pane__item" data-on={i === at ? '' : undefined}>
            <h3><Link href={`/research/${it.paper_id}`}>{it.headline}</Link></h3>
            <p className="rh-pane__lead">{it.takeaway}</p>
            <p><b>Why it matters:</b> {it.why}</p>
            <p><b>Yes, but:</b> {it.but}</p>
            {it.question && <p><b>Part of a bigger question:</b> <a href={`#q-${it.question.id}`}>{it.question.text}</a></p>}
            <div className="rh-pane__links">
              {it.links.map((l) => <a key={l.url} className="btn btn--sm" href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>)}
              <span className="rh-pane__topics">{it.topics.map((t) => <Link key={t} href={topicHref(t)}>{topicLabel(t)}</Link>)}</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
