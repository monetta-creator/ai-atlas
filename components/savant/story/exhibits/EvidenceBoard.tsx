'use client';

import { useState } from 'react';
import { GRADE_LABEL, SOURCE_TYPE_LABEL, type Grade, type SourceType, type StorySource } from '@/lib/savant/story-types';
import { dateLabel } from '@/lib/format';
import { Chip } from '@/components/ui';
import { useSourcePanel } from '../SourceContext';

// The evidence board: every source in the issue, in columns by grade, with
// type filters. A card opens the source panel.

const GRADES: Grade[] = ['A', 'B', 'C', 'D'];

export default function EvidenceBoard({ sources, nums }: { sources: StorySource[]; nums: Record<string, number> }) {
  const { open } = useSourcePanel();
  const types = [...new Set(sources.map((s) => s.type))] as SourceType[];
  const [type, setType] = useState<SourceType | 'all'>('all');
  const shown = sources.filter((s) => type === 'all' || s.type === type).sort((a, b) => (nums[a.id] ?? 999) - (nums[b.id] ?? 999));

  return (
    <div className="sv2-board">
      <div className="sv2-board__filters" role="group" aria-label="Filter by source type">
        <Chip pressed={type === 'all'} count={sources.length} onClick={() => setType('all')}>All</Chip>
        {types.map((t) => (
          <Chip key={t} pressed={type === t} count={sources.filter((s) => s.type === t).length} onClick={() => setType(t)}>{SOURCE_TYPE_LABEL[t]}</Chip>
        ))}
      </div>
      <div className="sv2-board__cols">
        {GRADES.map((g) => {
          const list = shown.filter((s) => s.grade === g);
          if (!list.length) return null;
          return (
            <section key={g} className="sv2-board__col" aria-label={`Grade ${g}: ${GRADE_LABEL[g]}`}>
              <header className="sv2-board__head">
                <span className="sv2-grade" data-grade={g} aria-hidden="true">{g}</span>
                <span className="sv2-board__what">{GRADE_LABEL[g]}</span>
                <span className="sv2-board__count">{list.length}</span>
              </header>
              {list.map((s) => (
                <button key={s.id} type="button" className="sv2-board__card" onClick={(e) => open(s.id, e.currentTarget)}>
                  <span className="sv2-board__n">{nums[s.id]}</span>
                  <span className="sv2-board__title">{s.title}</span>
                  <span className="sv2-board__meta">{[SOURCE_TYPE_LABEL[s.type], s.publisher, s.date ? dateLabel(s.date) : null].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
