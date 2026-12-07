'use client';

import { useSourcePanel } from './SourceContext';

// A footnote: the source's number as a small superscript button that opens
// the source panel. The number is the reading-order number (citationOrder).
export default function Cite({ id, n }: { id: string; n: number }) {
  const { open, current } = useSourcePanel();
  return (
    <button
      type="button"
      className="sv2-cite"
      aria-label={`Source ${n}`}
      aria-pressed={current === id}
      onClick={(e) => open(id, e.currentTarget)}
    >
      {n}
    </button>
  );
}

// A run of footnotes for an exhibit or a judgment ("Sources 2, 4, 7").
export function CiteList({ ids, nums, label = 'Sources' }: { ids: string[]; nums: Record<string, number>; label?: string }) {
  const known = [...new Set(ids)].filter((id) => nums[id]).sort((a, b) => nums[a] - nums[b]);
  if (!known.length) return null;
  return (
    <span className="sv2-citelist">
      <span className="sv2-citelist__label">{known.length === 1 ? label.replace(/s$/, '') : label}</span>
      {known.map((id) => <Cite key={id} id={id} n={nums[id]} />)}
    </span>
  );
}
