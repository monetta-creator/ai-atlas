'use client';

import { useEffect, useState } from 'react';

// Reading aids for the story body: a thin progress bar pinned under the
// toolbar while the body scrolls, and (on wide windows, by CSS) a sticky
// section rail whose active row follows the reading position. State only
// changes inside scroll and observer callbacks, never during render.

export interface RailSection { id: string; label: string }

export default function Rail({ sections, bodyId }: { sections: RailSection[]; bodyId: string }) {
  const [progress, setProgress] = useState(0);
  const [active, setActive] = useState<string | null>(sections[0]?.id ?? null);

  useEffect(() => {
    const body = document.getElementById(bodyId);
    if (!body) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = body.getBoundingClientRect();
      const span = r.height - window.innerHeight * 0.6;
      const p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : r.top < 0 ? 1 : 0;
      setProgress(p);
      // The active section: the last heading above a line a third of the way down.
      const line = window.innerHeight * 0.33;
      let cur: string | null = sections[0]?.id ?? null;
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= line) cur = s.id;
      }
      setActive(cur);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure); };
    onScroll(); // first measure on the next frame (no synchronous setState in the effect)
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [sections, bodyId]);

  return (
    <>
      <div className="sv2-progress" aria-hidden="true"><span style={{ transform: `scaleX(${progress})` }} /></div>
      <nav className="sv2-rail" aria-label="Sections of this issue">
        <p className="sv2-rail__head">In this issue</p>
        <ol>
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} title={s.label} aria-current={active === s.id ? 'location' : undefined}>{s.label}</a>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
