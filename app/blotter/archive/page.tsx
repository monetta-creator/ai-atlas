import { Empty } from '@/components/ui';
import Link from 'next/link';
import { isAdmin, isPreview } from '@/lib/auth';
import { listEditions } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import PageTop from '@/components/PageTop';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Edition archive · The AI Atlas' };

// A month-grouped calendar of every past edition, newest first within each
// month. Guests see published editions only; admins (out of preview) also
// see days that ran but were never published.
function monthLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export default async function BlotterArchive() {
  const admin = (await isAdmin()) && !(await isPreview());
  const editions = await listEditions(120, !admin);

  const byMonth = new Map<string, typeof editions>();
  for (const e of editions) {
    const key = e.day.slice(0, 7);
    const bucket = byMonth.get(key) ?? [];
    bucket.push(e);
    byMonth.set(key, bucket);
  }
  const months = [...byMonth.keys()].sort((a, b) => b.localeCompare(a));

  return (
    <>
      <section className="wrap" style={{ maxWidth: 780, paddingBottom: 100 }}>
        <PageTop pathname="/blotter/archive" label="Archive" viewer={{ admin, portal: admin }} />

        {months.length === 0 ? (
          <Empty icon="calendar" title="No editions yet">The first edition writes itself at 16:45 UTC on the next weekday.</Empty>
        ) : (
          <div className="ed-archive">
            {months.map((m) => {
              const rows = [...(byMonth.get(m) ?? [])].sort((a, b) => b.day.localeCompare(a.day));
              return (
                <section key={m} aria-labelledby={`m-${m}`}>
                  <h2 id={`m-${m}`} className="ed-archive-month">{monthLabel(rows[0].day)}</h2>
                  <ul className="ed-archive-list">
                    {rows.map((e) => (
                      <li key={e.id} className="ed-archive-row">
                        <Link href={`/blotter/${e.day}`} className="ed-archive-link">
                          <span className="ed-archive-date">{dateLabel(e.day)}</span>
                          <span className="ed-archive-hed">{e.headline ?? `Edition of ${dateLabel(e.day)}`}</span>
                          {e.numbers && <span className="ed-archive-n">{e.numbers.itemsRead} items read</span>}
                        </Link>
                        <a
                          className="btn btn--sm"
                          href={`/blotter/${e.day}/pdf`}
                          aria-label={`PDF of the ${dateLabel(e.day)} edition`}
                        >
                          PDF
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
