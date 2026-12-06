'use client';

import { Icon } from '@/components/ui/icons';
import { useState } from 'react';
import type { TicketKind } from '@/lib/types';
import FeedbackDialog from '@/components/feedback/FeedbackDialog';

// The two feedback entry points, as rows in the sidebar's Help section:
// Report a Bug and Request a Feature. The component owns its dialogs.
export default function FeedbackButtons({ variant }: { variant: 'sidebar' }) {
  const [open, setOpen] = useState<TicketKind | null>(null);

  const dialogs = (
    <>
      <FeedbackDialog kind="bug" open={open === 'bug'} onClose={() => setOpen(null)} />
      <FeedbackDialog kind="feature" open={open === 'feature'} onClose={() => setOpen(null)} />
    </>
  );

  if (variant === 'sidebar') {
    return (
      <>
        <button type="button" className="row--nav" onClick={() => setOpen('bug')}>
          <Icon name="warning" /><span className="row__title">Report a Bug</span>
        </button>
        <button type="button" className="row--nav" onClick={() => setOpen('feature')}>
          <Icon name="bulb" /><span className="row__title">Request a Feature</span>
        </button>
        {dialogs}
      </>
    );
  }

  return null;
}
