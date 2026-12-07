'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { ButtonLink, Inspector } from '@/components/ui';
import { GRADE_LABEL, SOURCE_TYPE_LABEL, type StorySource } from '@/lib/savant/story-types';
import { sourceMeta } from './source-meta';

// The story's source panel: any footnote, exhibit source line or evidence
// card calls open(id) and the kit Inspector slides in with the source's
// title, publisher, date, type, grade, the passage the research used, and a
// link out. One panel per issue page.

interface Ctx { open: (id: string, from?: HTMLElement | null) => void; current: string | null }
const SourceCtx = createContext<Ctx>({ open: () => {}, current: null });

export function useSourcePanel(): Ctx {
  return useContext(SourceCtx);
}

export default function SourceProvider({ sources, nums, children }: { sources: StorySource[]; nums: Record<string, number>; children: ReactNode }) {
  const [current, setCurrent] = useState<string | null>(null);
  // On a wide window the panel takes its width from the column, so the story
  // reflows when it opens or closes. The footnote that opened it stays where
  // the reader's eye was: its viewport position is held through the reflow.
  const anchor = useRef<{ el: HTMLElement; top: number } | null>(null);
  const hold = useCallback(() => {
    const fix = () => {
      const a = anchor.current;
      if (!a || !a.el.isConnected) return;
      const d = a.el.getBoundingClientRect().top - a.top;
      if (Math.abs(d) > 1) window.scrollBy(0, d);
    };
    requestAnimationFrame(fix);
    setTimeout(fix, 180);
    setTimeout(fix, 380);
  }, []);
  const open = useCallback((id: string, from?: HTMLElement | null) => {
    if (from) anchor.current = { el: from, top: from.getBoundingClientRect().top };
    setCurrent(id);
    hold();
  }, [hold]);
  const close = useCallback(() => {
    const a = anchor.current;
    if (a?.el.isConnected) a.top = a.el.getBoundingClientRect().top;
    setCurrent(null);
    hold();
  }, [hold]);
  const value = useMemo(() => ({ open, current }), [open, current]);
  const s = sources.find((x) => x.id === current) ?? null;
  const n = s ? nums[s.id] : null;

  return (
    <SourceCtx.Provider value={value}>
      {children}
      <Inspector
        open={!!s}
        onClose={close}
        icon="doc"
        kind={n ? `Source ${n}` : 'Source'}
        code={s ? `Grade ${s.grade} · ${SOURCE_TYPE_LABEL[s.type]}` : undefined}
        actions={s ? (
          s.url.startsWith('/')
            ? <ButtonLink href={s.url} variant="primary" size="sm" icon="open">Open the Record</ButtonLink>
            : <ButtonLink href={s.url} variant="primary" size="sm" icon="open" target="_blank" rel="noopener noreferrer">Open the Source</ButtonLink>
        ) : undefined}
      >
        {s && (
          <>
            <div className="sv2-src">
              <p className="sv2-src__title">{s.title}</p>
              <p className="sv2-src__meta">{sourceMeta(s, false)}</p>
            </div>
            <div className="sv2-src__grade" data-grade={s.grade}>
              <span className="sv2-grade" data-grade={s.grade} aria-hidden="true">{s.grade}</span>
              <div>
                <p className="sv2-src__gradeword">Grade {s.grade}</p>
                <p className="sv2-src__gradewhat">{GRADE_LABEL[s.grade]}</p>
              </div>
            </div>
            {s.quote && (
              <figure className="sv2-src__quote">
                <blockquote>{s.quote}</blockquote>
                <figcaption>The passage the research used</figcaption>
              </figure>
            )}
          </>
        )}
      </Inspector>
    </SourceCtx.Provider>
  );
}
