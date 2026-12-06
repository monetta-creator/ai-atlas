import Link from 'next/link';
import type { CalibrationMove } from '@/lib/types';
import { heatTextVar, confidenceBand } from '@/lib/format';

// Recent confidence moves: the personal-layer pulse of the map. Admin-only
// (rendered only when personal); reuses getCalibration().moves. Shows the
// five most recent moves with their required rationale.
export default function ConfidenceMovementPanel({ moves }: { moves: CalibrationMove[] }) {
  const recent = moves.slice(0, 5);
  return (
    <section className="ls-card rec-moves">
      <header className="rec-section__head">
        <h2>Recent confidence moves</h2>
        <span className="rec-section__aside"><Link href="/calibration" className="link">Calibration</Link></span>
      </header>
      {recent.length === 0 ? (
        <p className="rec-empty">No confidence moves recorded yet. Every move you commit lands here.</p>
      ) : (
        <ol className="rec-moves__list">
          {recent.map((mv) => (
            <li key={mv.id}>
              <p className="rec-moves__line">
                {mv.href ? (
                  <Link href={mv.href} className="mono rec-code">{mv.code ?? mv.label.slice(0, 36)}</Link>
                ) : (
                  <span>{mv.label.slice(0, 36)}</span>
                )}
                <span className="num">
                  <span style={{ color: heatTextVar(confidenceBand(mv.old_confidence)) }}>{mv.old_confidence?.toFixed(2) ?? '–'}</span>
                  {' to '}
                  <span style={{ color: heatTextVar(confidenceBand(mv.new_confidence)) }}>{mv.new_confidence?.toFixed(2) ?? '–'}</span>
                </span>
                <span className="c-3">{mv.at}</span>
              </p>
              <p className="rec-moves__why">{mv.reason}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
