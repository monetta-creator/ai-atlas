import Link from 'next/link';
import type { ThesisTrackerEntry } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import { ButtonLink } from '@/components/ui';

// The thesis tracker on /map (guests): the latest saved run per standing
// thesis, each a card with the statement, when it ran, and the stance split,
// linking its public report. Guest-safe (everything shown comes from the
// public report itself). Renders nothing until a thesis report exists.
export default function ThesisTracker({ entries, admin }: { entries: ThesisTrackerEntry[]; admin: boolean }) {
  if (!entries.length) return null;
  return (
    <section className="rec-section rec-section--flush">
      <header className="rec-section__head">
        <h2>Thesis tracker</h2>
        <span className="rec-section__count">The hypotheses being tracked</span>
        {admin && <span className="rec-section__aside"><ButtonLink href="/theses" variant="plain" size="sm" iconEnd="chevRight">Theses</ButtonLink></span>}
      </header>
      <div className="rec-theses">
        {entries.map((e) => (
          <Link key={e.report_id} href={`/thesis-report/${e.report_id}`} className="rec-thesis">
            <span className="rec-thesis__statement">{e.statement}</span>
            <span className="rec-thesis__split num">
              <span className="s">{e.supports} supporting</span>
              <span className="c">{e.contradicts} contradicting</span>
              {e.mixed > 0 && <span className="n">{e.mixed} mixed</span>}
            </span>
            <span className="rec-thesis__meta">Updated {dateLabel(e.generated_at) ?? e.generated_at.slice(0, 10)}, {e.matched} signals matched</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
