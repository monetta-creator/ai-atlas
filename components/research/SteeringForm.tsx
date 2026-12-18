'use client';

import { useState, useTransition } from 'react';
import { saveBriefSteeringAction } from '@/lib/actions/preprint';
import { Button, Field, Textarea } from '@/components/ui';

// What the maintainer wants more or less of, in plain words. Tomorrow's
// picker reads it.
export default function SteeringForm({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [note, setNote] = useState('');
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveBriefSteeringAction(text).catch(() => ({ ok: false }));
          if (r.ok) setSaved(text);
          setNote(r.ok ? 'Saved. The next issue uses it.' : 'Not saved. Try again.');
        });
      }}
      style={{ display: 'grid', gap: 'var(--space-3)', maxWidth: 560 }}
    >
      <Field label="What should it look for?" hint="For example: more on voice agents and customer service, less on coding." htmlFor="steering">
        <Textarea id="steering" rows={3} maxLength={1000} value={text} onChange={(e) => { setText(e.target.value); setNote(''); }} />
      </Field>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
        <Button type="submit" disabled={pending || text === saved}>Save</Button>
        <span role="status" className="pp-line__meta">{note}</span>
      </div>
    </form>
  );
}
