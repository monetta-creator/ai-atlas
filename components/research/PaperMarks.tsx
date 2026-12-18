'use client';

import { useState, useTransition } from 'react';
import { markPaperAction } from '@/lib/actions/preprint';
import { Button } from '@/components/ui';

type Mark = 'saved' | 'hidden' | null;

// Save or Hide one paper (admin only; the action checks again). Neither
// decides what is published: Save keeps a paper on your list, Hide takes one
// off every page.
export default function PaperMarks({ paperId, mark: initial }: { paperId: string; mark: Mark }) {
  const [mark, setMark] = useState<Mark>(initial);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  function set(next: Mark) {
    const before = mark;
    setMark(next);
    setFailed(false);
    start(async () => {
      const r = await markPaperAction(paperId, next).catch(() => ({ ok: false }));
      if (!r.ok) { setMark(before); setFailed(true); }
    });
  }

  return (
    <span className="pp-marks">
      {failed && <span role="status" className="pp-line__meta">Not saved. Try again.</span>}
      <Button size="sm" variant="quiet" aria-pressed={mark === 'saved'} disabled={pending} onClick={() => set(mark === 'saved' ? null : 'saved')}>
        {mark === 'saved' ? 'Saved' : 'Save'}
      </Button>
      <Button size="sm" variant="quiet" aria-pressed={mark === 'hidden'} disabled={pending} onClick={() => set(mark === 'hidden' ? null : 'hidden')}>
        {mark === 'hidden' ? 'Hidden' : 'Hide'}
      </Button>
    </span>
  );
}
