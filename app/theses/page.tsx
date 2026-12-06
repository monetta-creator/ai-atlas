import Link from 'next/link';
import { adminGate } from '@/lib/admin-gate';
import { getTheses, getNavCounts } from '@/lib/data';
import { getEditContext } from '@/lib/content';
import { dateLabel } from '@/lib/format';
import Editable from '@/components/Editable';
import PageTop from '@/components/PageTop';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Theses · The AI Atlas' };

// Admin hub for standing theses: the claim-in, cited-report-out surface. Each
// thesis links to its run console (/theses/[id]); saved runs get public
// /thesis-report links to share.
export default async function ThesesPage() {
  const gate = await adminGate('/theses', 'Theses');
  if (gate) return gate;
  // Started before the page's own reads so the tab badges load beside them.
  const countsP = getNavCounts().catch(() => null);
  const admin = true as const;
  const { editing, txt } = await getEditContext();
  const theses = await getTheses();
  const counts = await countsP;

  return (
    <>
      <section className="wrap" style={{ maxWidth: 900, paddingBottom: 100 }}>
        <PageTop
          pathname="/theses"
          label="Theses"
          viewer={{ admin, portal: admin }}
          counts={counts}
          title={
            <Editable
              as="h1"
              k="theses.title"
              value={txt('theses.title', 'Theses')}
              editing={editing}
            />
          }
          action={<Link href="/theses/new" className="btn btn--primary">New thesis</Link>}
        />

        {theses.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--faint-ink)' }}>
            No theses yet. Create one to start tracking a hypothesis.
          </p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none' }} className="flex flex-col gap-3">
            {theses.map((t) => (
              <li key={t.id} style={{ opacity: t.status === 'archived' ? 0.6 : 1 }}>
                <Link href={`/theses/${t.id}`} className="plate">
                  <span
                    style={{
                      display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
                      fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.08em',
                      textTransform: 'uppercase', color: 'var(--faint-ink)', marginBottom: 8,
                    }}
                  >
                    <span>
                      {t.status === 'archived' ? 'Archived thesis' : 'Standing thesis'}
                      {t.claim_codes.length > 0 && <> · maps to {t.claim_codes.join(', ')}</>}
                    </span>
                    <span>
                      {t.report_count ?? 0} run{(t.report_count ?? 0) === 1 ? '' : 's'}
                      {t.last_generated_at && ` · ${dateLabel(t.last_generated_at) ?? t.last_generated_at.slice(0, 10)}`}
                    </span>
                  </span>
                  <span style={{ display: 'block', fontSize: 16.5, fontWeight: 600, lineHeight: 1.4 }}>
                    {t.statement}
                  </span>
                  {t.claim_codes.length === 0 && (
                    <span style={{ display: 'block', marginTop: 6, fontSize: 12, color: 'var(--heat-2-text)' }}>
                      Not yet mapped to a claim: reports run text-only.
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
