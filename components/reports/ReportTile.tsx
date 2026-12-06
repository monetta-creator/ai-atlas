import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ReportCard } from '@/lib/reports/cards';
import { Icon, type IconName } from '@/components/ui/icons';

// A report as a calm card (Native, 2026-12-06), replacing the miniature PDF
// cover on /reports and /savant/archive: a kind tile, the title, the subject
// or the sheet's bottom line, the deterministic stats as badges, and a foot
// with the date and the card's actions (PDF always; Open for decks; the
// admin's Publish and Delete arrive through `actions`). Server-safe markup;
// ReportGrid wraps it on the client for the admin actions.

const KIND_ICON: Record<string, IconName> = {
  savant: 'quill',
  field_report: 'map',
  edition: 'doc',
  roundup: 'flask',
  intel_deck: 'building',
  claim: 'claim',
  bridge: 'bridge',
  lens: 'signal',
  atlas: 'globe',
  period: 'chart',
  thesis: 'flag',
  deck: 'layers',
};
function kindIcon(card: ReportCard): IconName {
  if (card.family === 'deck') return 'layers';
  if (card.kind.startsWith('tooling_')) return 'wrench';
  return KIND_ICON[card.kind] ?? 'doc';
}
// One quiet tint per family of reports, carried by the tile only.
function kindTone(card: ReportCard): string {
  if (card.kind === 'savant') return 'accent';
  if (card.kind === 'field_report') return 'green';
  if (card.family === 'deck' || card.kind === 'intel_deck') return 'violet';
  if (card.kind.startsWith('tooling_') || card.kind === 'roundup') return 'teal';
  return 'neutral';
}

export default function ReportTile({ card, admin, actions }: { card: ReportCard; admin: boolean; actions?: ReactNode }) {
  const draft = !card.isPublished;
  // A dated kind (edition, intel deck) carries its date as the subject; the
  // foot already shows it, so the body skips a repeat.
  const body = card.abstract ?? (card.subject && card.subject !== card.date ? card.subject : null);
  return (
    <article className="rp-card" data-kind={card.kind}>
      <Link href={card.href} className="rp-card-main">
        <span className="rp-card-top">
          <span className="rp-tile" data-tone={kindTone(card)} aria-hidden="true"><Icon name={kindIcon(card)} size={20} /></span>
          <span className="rp-kind">{card.kindLabel}</span>
          {draft && (admin || card.family !== 'deck') && <span className="badge badge--warning">Draft</span>}
          {card.access === 'admin' && <span className="badge">Admin</span>}
        </span>
        <span className="rp-title">{card.title}</span>
        {card.subject && card.abstract && <span className="rp-subject">{card.subject}</span>}
        {body && <span className="rp-body">{body}</span>}
        {card.chips.length > 0 && (
          <span className="rp-chips">
            {card.chips.slice(0, 4).map((c) => <span key={c} className="badge">{c}</span>)}
          </span>
        )}
      </Link>
      <div className="rp-foot">
        <span className="rp-date">{card.date}</span>
        <div className="rp-actions">
          {card.family === 'deck' && (
            <Link href={card.href} className="btn btn--primary btn--sm">Open</Link>
          )}
          <a href={card.pdfHref} className="btn btn--sm" aria-label={`PDF of ${card.title}`}>
            <Icon name="download" size={14} />PDF
          </a>
          {actions}
        </div>
      </div>
    </article>
  );
}
