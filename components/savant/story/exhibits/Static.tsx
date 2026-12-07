import type { ReactNode } from 'react';
import { dateLabel } from '@/lib/format';
import { Icon } from '@/components/ui';
import type { StorySource } from '@/lib/savant/story-types';
import Cite from '../Cite';

// The exhibits that need no interaction: a document excerpt, a compact
// table, and a numbered flow. Server components.

function marked(text: string, highlights: string[]): ReactNode[] {
  const hs = highlights.filter((h) => h && text.includes(h)).sort((a, b) => text.indexOf(a) - text.indexOf(b));
  const out: ReactNode[] = [];
  let at = 0;
  hs.forEach((h, i) => {
    const k = text.indexOf(h, at);
    if (k < 0) return;
    if (k > at) out.push(text.slice(at, k));
    out.push(<mark key={i}>{h}</mark>);
    at = k + h.length;
  });
  if (at < text.length) out.push(text.slice(at));
  return out;
}

export function Excerpt({ source, text, highlights, note, nums }: {
  source: StorySource | undefined; text: string; highlights: string[]; note?: string; nums: Record<string, number>;
}) {
  const external = source && !source.url.startsWith('/');
  return (
    <div className="sv2-doc">
      <div className="sv2-doc__head">
        <span className="sv2-doc__icon" aria-hidden="true"><Icon name="doc" size={16} /></span>
        <div className="sv2-doc__meta">
          <p className="sv2-doc__title">{source?.title ?? 'Source document'}</p>
          <p className="sv2-doc__pub">{[source?.publisher, source?.date ? dateLabel(source.date) : null].filter(Boolean).join(' · ')}</p>
        </div>
        {source && nums[source.id] ? <Cite id={source.id} n={nums[source.id]} /> : null}
      </div>
      <blockquote className="sv2-doc__text">{marked(text, highlights)}</blockquote>
      {note && <p className="sv2-doc__note">{note}</p>}
      {source && (
        <a className="sv2-doc__link" href={source.url} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
          {external ? 'Read the document' : 'Open the record'} <Icon name="open" size={12} />
        </a>
      )}
    </div>
  );
}

export function DataTable({ columns, rows, nums }: { columns: string[]; rows: { cells: string[]; source?: string }[]; nums: Record<string, number> }) {
  const anySource = rows.some((r) => r.source && nums[r.source]);
  return (
    <div className="table-wrap sv2-table">
      <table className="table">
        <thead>
          <tr>
            {columns.map((c, i) => <th key={i} scope="col"><span className="sv2-table__th">{c}</span></th>)}
            {anySource && <th scope="col"><span className="sv2-table__th">Source</span></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {columns.map((c, j) => <td key={j} data-label={c} className={j === 0 ? 'sv2-table__first' : undefined}>{r.cells[j] ?? ''}</td>)}
              {anySource && <td data-label="Source">{r.source && nums[r.source] ? <span><Cite id={r.source} n={nums[r.source]} /></span> : null}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Flow({ steps, nums }: { steps: { title: string; detail: string; source?: string }[]; nums: Record<string, number> }) {
  return (
    <ol className="sv2-flow" data-count={steps.length}>
      {steps.map((s, i) => (
        <li key={i} className="sv2-flow__step">
          <span className="sv2-flow__n" aria-hidden="true">{i + 1}</span>
          <p className="sv2-flow__title">{s.title}</p>
          <p className="sv2-flow__detail">{s.detail}{s.source && nums[s.source] ? <> <Cite id={s.source} n={nums[s.source]} /></> : null}</p>
        </li>
      ))}
    </ol>
  );
}
