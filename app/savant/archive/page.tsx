import Link from 'next/link';
import { getPortalIdentity } from '@/lib/portal/identity';
import { listSavantIssueMetas } from '@/lib/data/savant-issues';
import { toSheetCard } from '@/lib/reports/cards';
import ReportTile from '@/components/reports/ReportTile';
import SavantMasthead from '@/components/savant/SavantMasthead';
import { Empty } from '@/components/ui';
import PageTop from '@/components/PageTop';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Savant archive · The AI Atlas' };

// Every past issue, newest first, as the Report Portal's own cards
// (components/reports/ReportTile) in an .rp-grid, so an issue reads exactly
// like it does on /reports.
// Key-gated like the issue itself: an access-key holder or the admin gets
// the grid; anyone else gets the masthead and a plate pointing at how to
// get a key, never the list of issue titles (a title can name what the
// week's peer watch covered).
export default async function SavantArchivePage() {
  const identity = await getPortalIdentity();
  const allowed = identity.tier === 'admin' || identity.active;
  const metas = allowed ? await listSavantIssueMetas(identity.tier !== 'admin') : [];
  const cards = metas.map(toSheetCard);

  return (
    <section className="wrap rp-wrap" style={{ maxWidth: 900, paddingBottom: 100 }}>
      <PageTop
        pathname="/savant/archive"
        label="Archive"
        infoKey="/savant/archive"
        viewer={{ admin: identity.tier === 'admin', portal: identity.active }}
      />

      {!allowed ? (
        <div className="sv-wrap">
          <SavantMasthead />
          <div className="sv-lockplate">
            <p className="sv-lock-head">Read with an access key</p>
            <p className="sv-lock-body">
              The Savant archive lists every past issue by title, and a title can name what that week&rsquo;s peer and
              market watch covered. It needs an access key or the admin password.
            </p>
            <div className="sv-lock-actions">
              <Link href="/datasets/request" className="btn btn--primary btn--sm">Request an Access Key</Link>
              <Link href="/reports" className="btn btn--quiet btn--sm">Report Portal</Link>
            </div>
          </div>
        </div>
      ) : cards.length === 0 ? (
        <Empty icon="quill" title="No issues yet">The first issue writes itself Friday 20:00 UTC.</Empty>
      ) : (
        <div className="rp-grid">
          {cards.map((card) => <ReportTile key={card.id} card={card} admin={false} />)}
        </div>
      )}
    </section>
  );
}
