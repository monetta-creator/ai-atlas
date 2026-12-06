import { Icon } from '@/components/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin, isPreview } from '@/lib/auth';
import { getEditionForDay, listEditions } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import { isRealDay } from '@/lib/route-shapes';
import PageTop from '@/components/PageTop';
import EditionView from '@/components/edition/EditionView';
import EditionPdfButton from '@/components/edition/EditionPdfButton';

export const dynamic = 'force-dynamic';

// Shared with proxy.ts, which already 404s a malformed /blotter/<day> before this renders; kept here as the in-page guard so the ::date cast never sees a bad day.

// Cheap and never throws: a bad or missing day just falls back to the
// generic title, the page body 404s on its own read.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ day: string }>;
}): Promise<Metadata> {
  const { day } = await params;
  if (!isRealDay(day)) return { title: 'Daily edition · The AI Atlas' };
  return { title: `Daily edition, ${dateLabel(day)} · The AI Atlas` };
}

// The archive read of one day's edition. Public once published; admins (out
// of preview) can also open an unpublished day to check a run before it
// goes out. Prev/next walk the full day index so the reader can page through
// the archive without going back to the calendar.
export default async function BlotterDay({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!isRealDay(day)) notFound();

  const admin = (await isAdmin()) && !(await isPreview());
  const [edition, list] = await Promise.all([
    getEditionForDay(day),
    listEditions(400, !admin),
  ]);
  if (!edition || !(edition.is_published || admin)) notFound();

  const sorted = [...list].sort((a, b) => a.day.localeCompare(b.day));
  const idx = sorted.findIndex((e) => e.day === day);
  const prev = idx > 0 ? sorted[idx - 1] : null;
  const next = idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null;

  return (
    <>
      <section className="wrap" style={{ maxWidth: 1080, paddingBottom: 100 }}>
        <PageTop
          pathname={`/blotter/${day}`}
          label={dateLabel(day) ?? day}
          infoKey="/blotter/[day]"
          compact
          viewer={{ admin, portal: admin }}
          action={<EditionPdfButton day={day} />}
        >
          <nav className="ed-daynav" aria-label="Other editions">
            {prev ? (
              <Link href={`/blotter/${prev.day}`} className="btn btn--sm">
                <Icon name="chevLeft" size={14} />{dateLabel(prev.day)}
              </Link>
            ) : (
              <span className="btn btn--sm is-off" aria-disabled="true"><Icon name="chevLeft" size={14} />Earlier</span>
            )}
            {next ? (
              <Link href={`/blotter/${next.day}`} className="btn btn--sm">
                {dateLabel(next.day)}<Icon name="chevRight" size={14} />
              </Link>
            ) : (
              <span className="btn btn--sm is-off" aria-disabled="true">Later<Icon name="chevRight" size={14} /></span>
            )}
          </nav>
        </PageTop>

        <EditionView edition={edition} admin={admin} />
      </section>
    </>
  );
}
