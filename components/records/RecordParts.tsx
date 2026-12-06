import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Evidence, Rationale } from '@/lib/types';
import type { getSignalsTouchingClaim, getPapersForTarget, getThesesForTarget } from '@/lib/data';
import { dateLabel, SIGNAL_LENS_LABEL } from '@/lib/format';
import { Badge, Dir, Icon, Stat, Tally, fmtCount, type Direction } from '@/components/ui';

// The record-page parts shared by claims and bridges (Native, 2026-12-06):
// the evidence section (stats, tally, the latest rows, the rest behind a
// disclosure), the related lists (signals, research, theses, what a record
// bears on), and the admin rationale history. Styles: records.css `.rec-*`.

type Signals = Awaited<ReturnType<typeof getSignalsTouchingClaim>>;
type Papers = Awaited<ReturnType<typeof getPapersForTarget>>;
type Theses = Awaited<ReturnType<typeof getThesesForTarget>>;

const SHOWN = 12;

export function RecSection({ title, count, children, aside }: { title: ReactNode; count?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rec-section">
      <header className="rec-section__head">
        <h2>{title}</h2>
        {count !== undefined && <span className="rec-section__count">{count}</span>}
        {aside && <span className="rec-section__aside">{aside}</span>}
      </header>
      {children}
    </section>
  );
}

function EvidenceRow({ ev, admin }: { ev: Evidence; admin: boolean }) {
  const title = ev.signal_title ?? ev.source_title ?? null;
  const when = dateLabel(ev.created_at);
  return (
    <li className="rec-ev">
      <div className="rec-ev__dir"><Dir direction={ev.direction as Direction} /></div>
      <div className="rec-ev__main">
        {title ? (
          ev.signal_id ? <Link href={`/signals/${ev.signal_id}`} className="rec-ev__title">{title}</Link> : <span className="rec-ev__title">{title}</span>
        ) : (
          <span className="rec-ev__title rec-ev__title--plain">{ev.direction === 'supports' ? 'Supporting' : ev.direction === 'contradicts' ? 'Contradicting' : 'Neutral'} evidence</span>
        )}
        {ev.excerpt && <p className="rec-ev__excerpt">{ev.excerpt}</p>}
        {admin && ev.note && <p className="rec-ev__note">{ev.note}</p>}
        <p className="rec-ev__meta">
          {ev.source_outlet && <span>{ev.source_outlet}</span>}
          {ev.lens && <span>{SIGNAL_LENS_LABEL[ev.lens]}</span>}
          <span>Weight {ev.weight}</span>
          {admin && ev.reliability_prior != null && <span>Prior {ev.reliability_prior}</span>}
        </p>
      </div>
      {when && <time className="rec-ev__date" dateTime={ev.created_at}>{when}</time>}
    </li>
  );
}

// Evidence: the counts first (numbers beside colour), then the latest rows.
export function EvidenceSection({ evidence, counts, admin }: {
  evidence: Evidence[];
  counts: { supports: number; contradicts: number; neutral: number; oneSided: boolean };
  admin: boolean;
}) {
  const total = counts.supports + counts.contradicts + counts.neutral;
  const shown = evidence.slice(0, SHOWN);
  const rest = evidence.slice(SHOWN);
  return (
    <RecSection title="Evidence" count={total ? `${fmtCount(total)} in the record` : undefined}>
      {total > 0 && (
        <div className="rec-evstats">
          <div className="rec-stats">
            <Stat figure={total} label="Total" />
            <Stat figure={counts.supports} label="Supporting" keyTone="supports" />
            <Stat figure={counts.contradicts} label="Contradicting" keyTone="contradicts" />
            <Stat figure={counts.neutral} label="Neutral" keyTone="neutral" />
          </div>
          <Tally supports={counts.supports} contradicts={counts.contradicts} neutral={counts.neutral} compact />
        </div>
      )}
      {counts.oneSided && (
        <p className="rec-warning"><Icon name="warning" size={14} />One-sided: every piece of evidence points the same way.</p>
      )}
      {evidence.length === 0 ? (
        <p className="rec-empty">No evidence attached yet.</p>
      ) : (
        <>
          <ol className="rec-evlist">
            {shown.map((ev) => <EvidenceRow key={ev.id} ev={ev} admin={admin} />)}
          </ol>
          {rest.length > 0 && (
            <details className="rec-more">
              <summary>Show the other {fmtCount(rest.length)}</summary>
              <ol className="rec-evlist">
                {rest.map((ev) => <EvidenceRow key={ev.id} ev={ev} admin={admin} />)}
              </ol>
            </details>
          )}
        </>
      )}
    </RecSection>
  );
}

// A quiet list of links: a leading cell (a code, a date, a relation), the
// text, an optional trailing badge.
export function RecList({ items }: { items: { key: string; href?: string | null; lead?: ReactNode; text: ReactNode; end?: ReactNode }[] }) {
  return (
    <ul className="rec-list">
      {items.map((it) => {
        const body = (
          <>
            {it.lead !== undefined && <span className="rec-list__lead">{it.lead}</span>}
            <span className="rec-list__text">{it.text}</span>
            {it.end && <span className="rec-list__end">{it.end}</span>}
          </>
        );
        return (
          <li key={it.key}>
            {it.href ? <Link href={it.href} className="rec-list__row">{body}</Link> : <span className="rec-list__row rec-list__row--static">{body}</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function RelationWord({ relation }: { relation: string }) {
  const d: Direction = relation === 'supports' ? 'supports' : relation === 'contradicts' ? 'contradicts' : 'neutral';
  const word = relation === 'supports' ? 'Supports' : relation === 'contradicts' ? 'Contradicts' : relation === 'depends_on' ? 'Depends on' : relation.charAt(0).toUpperCase() + relation.slice(1).replace(/_/g, ' ');
  return <Dir direction={d}>{word}</Dir>;
}

export function RelatedSignals({ signals, admin }: { signals: Signals; admin: boolean }) {
  if (!signals.length) return null;
  return (
    <RecSection title="Signals on the board" count={fmtCount(signals.length)}>
      <RecList
        items={signals.map((s) => ({
          key: s.id,
          href: `/signals/${s.id}`,
          lead: <span className="rec-date">{dateLabel(s.published_at) ?? '–'}</span>,
          text: s.title,
          end: admin && !s.is_published ? <Badge tone="neutral">Draft</Badge> : undefined,
        }))}
      />
    </RecSection>
  );
}

export function RelatedPapers({ papers }: { papers: Papers }) {
  if (!papers.length) return null;
  return (
    <RecSection title="Research bearing on this" count="Advisory, never evidence">
      <RecList
        items={papers.map((p) => ({
          key: p.id,
          href: `/research/${p.id}`,
          lead: <span className="rec-date">{p.published_at ? dateLabel(p.published_at) ?? p.published_at : '–'}</span>,
          text: p.title,
        }))}
      />
    </RecSection>
  );
}

// Guests link the latest public report; only admins link the workflow page.
export function TrackingTheses({ theses, admin, title = 'Theses tracking this claim' }: { theses: Theses; admin: boolean; title?: string }) {
  if (!theses.length) return null;
  return (
    <RecSection title={title}>
      <RecList
        items={theses.map((t) => ({
          key: t.id,
          href: admin ? `/theses/${t.id}` : t.latest_report_id ? `/thesis-report/${t.latest_report_id}` : null,
          lead: <Icon name="flag" size={14} />,
          text: t.statement,
        }))}
      />
    </RecSection>
  );
}

export function RationaleHistory({ rationales }: { rationales: Rationale[] }) {
  return (
    <RecSection title="Rationale history" count="Admin only">
      {rationales.length === 0 ? (
        <p className="rec-empty">No confidence moves yet.</p>
      ) : (
        <ol className="rec-rationales">
          {rationales.map((r) => (
            <li key={r.id}>
              <p className="rec-rationale__move num">{r.old_confidence ?? '–'} to {r.new_confidence ?? '–'}<span>{dateLabel(r.created_at)}</span></p>
              <p className="rec-rationale__why">{r.reason}</p>
              {r.evidence_id && (r.evidence_source || r.evidence_excerpt) && (
                <p className="rec-rationale__cites">
                  Cites {r.evidence_direction ?? ''} evidence{r.evidence_source ? `: ${r.evidence_source}` : ''}{r.evidence_excerpt ? `. ${r.evidence_excerpt}` : ''}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </RecSection>
  );
}
