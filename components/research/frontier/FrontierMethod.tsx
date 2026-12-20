'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui';
import { BANDS, methodSections, type MethodStats } from '@/lib/research/frontier/core';

// The eye button and the explainer it opens: how the map is made, in words a
// person can repeat to someone else. The text is built in
// lib/research/frontier/core.ts from the same constants the map uses. Same
// overlay as the page-info dialog: Escape, the backdrop and Close dismiss it.
export default function FrontierMethod({ stats }: { stats: MethodStats }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <Button size="sm" icon="eye" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>How This Works</Button>
      {open && (
        <div className="fb-overlay" role="presentation" onClick={() => setOpen(false)}>
          <div className="fb-card fr-method" role="dialog" aria-modal="true" aria-labelledby="fr-method-title" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="btn btn--quiet btn--sm fb-close" onClick={() => setOpen(false)} autoFocus aria-label="Close" title="Close (Esc)">✕</button>
            <h2 id="fr-method-title" className="fb-title">How the Frontier map works</h2>
            <p className="fb-sub">What a dot is, how it is scored, and what the ring means. Everything here is computed; no person picks or checks a paper.</p>
            <div className="fr-method__key fr" aria-hidden="true">
              <div>{BANDS.map((b, i) => <span key={b}><i data-band={i} />{b}{i === BANDS.length - 1 ? ' and up' : ''}</span>)}</div>
              <div><span><i data-mark="brief" />In a daily brief</span><span><i data-mark="ring" />At the frontier of its topic</span></div>
            </div>
            <div className="fr-method__body">
              {methodSections(stats).map((s) => (
                <section key={s.heading}>
                  <h3>{s.heading}</h3>
                  {s.body.map((para) => <p key={para}>{para}</p>)}
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
