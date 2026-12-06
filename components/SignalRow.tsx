import Link from 'next/link';
import type { Signal } from '@/lib/types';
import { dateLabel, touchHref, signalLensColor, SIGNAL_LENS_LABEL, SIGNIFICANCE_LABEL, significanceTextColor } from '@/lib/format';
import { publishSignalAction, archiveSignalAction, unarchiveSignalAction } from '@/lib/actions';
import { Icon } from '@/components/ui';

// One signal as a row of the board's table (Native, 2026-12-06): date, the
// title with a one-line summary, the source's site, lenses as quiet words with
// a colour key, significance as a word, and the claims it touches as codes,
// each with its direction (supports / contradicts) as a glyph and a title.
// The row is the selection target (SignalFeed opens the inspector); the title,
// the source and every code are their own links. Admin rows carry the
// publish / edit / archive actions at the end.
const TOUCH_CAP = 4;
const TOUCH_GLYPH = { supports: 'plusC', contradicts: 'minusC' } as const;
const TOUCH_WORD = { supports: 'supports', contradicts: 'contradicts', neutral: 'neutral' } as const;

export function sourceSite(url: string | null | undefined): string | null {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
}

export default function SignalRow({
  signal, admin, redirectTo = '/signals', selected, onSelect, onKey,
}: {
  signal: Signal;
  admin: boolean;
  redirectTo?: string;
  selected: boolean;
  onSelect: () => void;
  onKey: (e: React.KeyboardEvent<HTMLTableRowElement>) => void;
}) {
  const date = dateLabel(signal.published_at);
  const site = sourceSite(signal.source_url);
  const touches = signal.claim_touches.slice(0, TOUCH_CAP);
  const more = signal.claim_touches.length - touches.length;

  return (
    <tr
      className="sb-row"
      tabIndex={0}
      aria-selected={selected}
      data-signal={signal.id}
      onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button, form')) onSelect(); }}
      onKeyDown={onKey}
    >
      <td className="sb-date num">{date ?? '–'}</td>
      <td className="sb-main">
        <Link href={`/signals/${signal.id}`} className="sb-title">{signal.title}</Link>
        {admin && !signal.is_published && (
          <span className="badge badge--warning sb-state">{signal.archived_at ? 'Archived' : 'Draft'}</span>
        )}
        {signal.summary && <span className="sb-summary">{signal.summary}</span>}
      </td>
      <td className="sb-source">
        {site && signal.source_url ? (
          <a href={signal.source_url} target="_blank" rel="noopener noreferrer" className="sb-site" title={signal.source_title ?? site}>{site}</a>
        ) : <span className="c-3">{signal.source_title ?? '–'}</span>}
      </td>
      <td className="sb-lenses">
        {signal.lenses.map((l) => (
          <span key={l} className="sb-lens" title={SIGNAL_LENS_LABEL[l]}><i className="key" style={{ background: signalLensColor(l) }} aria-hidden="true" />{SIGNAL_LENS_LABEL[l]}</span>
        ))}
      </td>
      <td className="sb-sig" style={{ color: significanceTextColor(signal.significance) }}>{SIGNIFICANCE_LABEL[signal.significance]}</td>
      <td className="sb-touches">
        {touches.map((code) => {
          const dir = signal.touch_dirs?.[code];
          const glyph = dir === 'supports' || dir === 'contradicts' ? TOUCH_GLYPH[dir] : null;
          return (
            <Link key={code} href={touchHref(code)} className="sb-code" data-dir={dir ?? undefined}
              title={dir ? `${code} · ${TOUCH_WORD[dir]}` : code}>
              {glyph && <Icon name={glyph} size={12} />}{code}
            </Link>
          );
        })}
        {more > 0 && <span className="c-3 num">+{more}</span>}
        {signal.claim_touches.length === 0 && <span className="c-3">–</span>}
      </td>
      {admin && (
        <td className="sb-actions">
          <form action={publishSignalAction}>
            <input type="hidden" name="id" value={signal.id} />
            <input type="hidden" name="publish" value={signal.is_published ? '0' : '1'} />
            <input type="hidden" name="redirect_to" value={redirectTo} />
            <button type="submit" className="btn btn--plain btn--sm">{signal.is_published ? 'Unpublish' : 'Publish'}</button>
          </form>
          <Link href={`/signals/${signal.id}/edit`} className="btn btn--quiet btn--sm">Edit</Link>
          {!signal.is_published && (
            <form action={signal.archived_at ? unarchiveSignalAction : archiveSignalAction}>
              <input type="hidden" name="id" value={signal.id} />
              <input type="hidden" name="redirect_to" value={redirectTo} />
              <button type="submit" className="btn btn--quiet btn--sm">{signal.archived_at ? 'Unarchive' : 'Archive'}</button>
            </form>
          )}
        </td>
      )}
    </tr>
  );
}
