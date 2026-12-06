import Link from 'next/link';
import type { ThesisDeskEntry } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import ThesisDraftBox from '@/components/ThesisDraftBox';
import { ButtonLink } from '@/components/ui';

// The /map thesis desk (admin only): every ACTIVE thesis as a card, report or
// not, each linking its workflow page (/theses/[id]: mapping, logic tree, gap
// diagnosis, reports). Guests keep the report-anchored ThesisTracker; this
// component must never render for them (it shows unmapped/no-run working state).
export default function ThesisStrip({ entries }: { entries: ThesisDeskEntry[] }) {
  return (
    <section className="rec-section rec-section--flush">
      <header className="rec-section__head">
        <h2>Theses</h2>
        <span className="rec-section__count">The hypotheses you track</span>
        <span className="rec-section__aside"><ButtonLink href="/theses" variant="plain" size="sm" iconEnd="chevRight">Console</ButtonLink></span>
      </header>
      <ThesisDraftBox />
      {entries.length === 0 ? (
        <p className="rec-empty">
          No standing theses yet. Type the hypothesis above: the Atlas maps it to claims and
          tracks it from there.
        </p>
      ) : (
        <div className="rec-theses">
          {entries.map((e) => (
            <Link key={e.id} href={`/theses/${e.id}`} className="rec-thesis">
              <span className="rec-thesis__statement">{e.statement}</span>
              {e.report_count > 0 ? (
                <span className="rec-thesis__split num">
                  <span className="s">{e.supports} supporting</span>
                  <span className="c">{e.contradicts} contradicting</span>
                  {e.mixed > 0 && <span className="n">{e.mixed} mixed</span>}
                </span>
              ) : (
                <span className="rec-thesis__meta">Open to map claims and run the first report</span>
              )}
              <span className="rec-thesis__meta">
                {e.claim_count > 0 ? `${e.claim_count} claim${e.claim_count === 1 ? '' : 's'} mapped` : 'Not yet mapped'}
                {e.gap_count > 0 && `, ${e.gap_count} gap${e.gap_count === 1 ? '' : 's'} flagged`}
                {e.report_count > 0 && e.last_generated_at
                  ? `, run ${dateLabel(e.last_generated_at) ?? e.last_generated_at.slice(0, 10)}`
                  : ', no runs yet'}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
