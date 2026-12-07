'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui';

// A list of short values entered one at a time: type, press Return (or a
// comma) to add; each value is a chip with a remove button. Backspace in an
// empty field removes the last chip. Used for the watchlist, the avoid list
// and the source domains on the Savant control panel.
export default function ChipInput({ id, values, onChange, placeholder, max = 30, transform }: {
  id: string;
  values: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  max?: number;
  transform?: (raw: string) => string;
}) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const v = (transform ? transform(raw) : raw).trim().slice(0, 80);
    if (!v || values.some((x) => x.toLowerCase() === v.toLowerCase()) || values.length >= max) return;
    onChange([...values, v]);
  };
  return (
    <div className="svc-chips">
      {values.map((v) => (
        <span key={v} className="svc-chip">
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
            <Icon name="x" size={12} />
          </button>
        </span>
      ))}
      <input
        id={id}
        className="svc-chips__input"
        value={draft}
        placeholder={values.length ? 'Add another' : placeholder}
        onChange={(e) => {
          const t = e.target.value;
          if (t.includes(',')) { t.split(',').slice(0, -1).forEach(add); setDraft(t.split(',').pop() ?? ''); }
          else setDraft(t);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); add(draft); setDraft(''); }
          else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1));
        }}
        onBlur={() => { if (draft.trim()) { add(draft); setDraft(''); } }}
      />
    </div>
  );
}
