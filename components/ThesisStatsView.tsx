import { SIGNAL_LENS_LABEL, signalLensTextColor, EVIDENCE_TYPE_LABEL } from '@/lib/format';
import type { EvidenceType, ThesisDelta, ThesisStats } from '@/lib/types';

// Display order for the by-type table: types with an observed outcome first,
// then merely-asserted types, unclassified last.
const EVIDENCE_TYPE_ORDER: EvidenceType[] = [
  'experiment', 'statistics', 'survey', 'projection', 'announcement', 'analysis', 'other',
];

// Presentational render of a thesis pack's computed stats (and, when present, the
// since-last-run delta). Pure server-side markup, no client JS; used by both the
// admin console preview and the public report view, so it must stay guest-safe
// (it only ever receives the guest-safe pack fields).

const STANCE_META: { key: keyof ThesisStats['stances']; label: string; color: string }[] = [
  { key: 'supports', label: 'Supporting', color: 'var(--supports-text)' },
  { key: 'contradicts', label: 'Contradicting', color: 'var(--contradicts-text)' },
  { key: 'mixed', label: 'Mixed', color: 'var(--heat-2-text)' },
  { key: 'neutral', label: 'Neutral', color: 'var(--neutral-text)' },
  { key: 'untyped', label: 'No direction', color: 'var(--text-3)' },
];

function Tile({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rec-tile">
      <span className="rec-tile__value" style={color ? { color } : undefined}>{value}</span>
      <span className="rec-tile__label">{label}</span>
    </div>
  );
}

export default function ThesisStatsView({ stats, delta }: { stats: ThesisStats; delta: ThesisDelta | null }) {
  const s = stats;
  // Older saved packs predate some fields; read them as absent.
  const byType = s.byType ?? null;
  const recencyShare = s.recencyShare ?? [];
  const lenses = s.lenses ?? [];
  const recency = s.recency ?? [];
  const domains = s.domains ?? [];
  return (
    <div className="rec-thstats">
      <div className="rec-tiles">
        <Tile label="Matched" value={`${s.matched} / ${s.scanned}`} />
        {(s.peripheral ?? 0) > 0 && <Tile label="Off-thesis" value={String(s.peripheral)} color="var(--text-3)" />}
        {STANCE_META.map((m) => (
          <Tile key={m.key} label={m.label} value={String(s.stances?.[m.key] ?? 0)} color={m.color} />
        ))}
        <Tile label="High significance" value={String(s.significance?.high ?? 0)} />
      </div>

      {(s.oneSided || s.thin) && (
        <p className="rec-warning">
          {s.oneSided && 'One-sided evidence: no contradicting signal in the corpus. '}
          {s.thin && 'Thin coverage: fewer than 5 matched signals.'}
        </p>
      )}

      <p className="rec-thstats__note">{s.corpusNote}</p>

      {s.matched > 0 && byType && (
        <div className="rec-thstats__types">
          <table className="table">
            <thead>
              <tr>
                <th scope="col"><span className="rec-th">Evidence type</span></th>
                <th scope="col" className="num"><span className="rec-th">Total</span></th>
                <th scope="col" className="num"><span className="rec-th">Supports</span></th>
                <th scope="col" className="num"><span className="rec-th">Contradicts</span></th>
              </tr>
            </thead>
            <tbody>
              {[...EVIDENCE_TYPE_ORDER, 'unclassified' as const]
                .filter((t) => (byType[t]?.total ?? 0) > 0)
                .map((t) => (
                  <tr key={t}>
                    <td>{t === 'unclassified' ? 'Unclassified' : EVIDENCE_TYPE_LABEL[t]}</td>
                    <td className="num">{byType[t].total}</td>
                    <td className="num" style={{ color: 'var(--supports-text)' }}>{byType[t].supports}</td>
                    <td className="num" style={{ color: 'var(--contradicts-text)' }}>{byType[t].contradicts}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {s.measured && s.asserted && (
            <p className="rec-thstats__line">
              Measured (experiments, statistics, surveys): {s.measured.supports} supporting, {s.measured.contradicts} contradicting.{' '}
              Asserted (projections, announcements, analysis, other): {s.asserted.supports} supporting, {s.asserted.contradicts} contradicting.
            </p>
          )}
        </div>
      )}

      {lenses.length > 0 && (
        <div className="rec-thstats__chips">
          {lenses.map((l) => (
            <span key={l.lens} className="badge" style={{ color: signalLensTextColor(l.lens) }}>
              {SIGNAL_LENS_LABEL[l.lens]} <span className="num">{l.n}</span>
            </span>
          ))}
        </div>
      )}

      {recency.length > 0 && (
        <p className="rec-thstats__line">
          By quarter:{' '}
          {recency.map((r, i) => (
            <span key={r.bucket}>{i > 0 && ', '}{r.bucket} <span className="num c-1">{r.n}</span></span>
          ))}
        </p>
      )}

      {recencyShare.some((r) => r.share !== null) && (
        <p className="rec-thstats__line">
          Share of that quarter&apos;s published signals:{' '}
          {recencyShare.map((r) => `${r.bucket} ${r.share === null ? '–' : `${Math.round(r.share * 100)}%`}`).join(', ')}
          {' '}(the counts above follow how much the Atlas published that quarter, not just this thesis).
        </p>
      )}

      {domains.length > 0 && (
        <p className="rec-thstats__line">
          Sources:{' '}
          {domains
            .map((d) => `${d.domain} (${d.n}${d.seen ? `, pipeline ${d.approved}/${d.seen} approved` : ''})`)
            .join(', ')}
        </p>
      )}

      {delta && (
        <div className="rec-delta">
          <strong>Since the last run</strong>{' '}
          ({delta.prev_generated_at.slice(0, 10)}):{' '}
          {delta.new_signal_tags.length === 0
            ? 'no new matching signals'
            : `${delta.new_signal_tags.length} new signal${delta.new_signal_tags.length === 1 ? '' : 's'} (${delta.new_signal_tags.join(', ')})`}
          {delta.removed_count > 0 && `, ${delta.removed_count} no longer match`}
          {delta.new_signal_tags.length > 0 && (
            <>
              {'. New stances: '}
              {delta.new_stances.supports} supporting, {delta.new_stances.contradicts} contradicting,{' '}
              {delta.new_stances.mixed} mixed, {delta.new_stances.neutral} neutral, {delta.new_stances.untyped} without direction
            </>
          )}
        </div>
      )}
    </div>
  );
}
