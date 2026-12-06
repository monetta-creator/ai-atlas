import Link from 'next/link';
import Editable from '@/components/Editable';
import PageTop from '@/components/PageTop';
import { descriptionFor } from '@/lib/page-info';
import { getEditContext } from '@/lib/content';
import { isAdmin } from '@/lib/auth';
import { GUIDES } from '@/lib/education/registry';
import { Icon } from '@/components/ui/icons';

// The Education hub: a public shelf of standalone guides, distinct from the
// Signal Board feed and the Argument Map. One quiet row per guide (Native,
// 2026-12-06): an icon tile, what it is and when it was added, the title,
// the summary, its topics and whether it ships a slide deck.
export const dynamic = 'force-dynamic';

// The registry stores the kicker in caps for the PDF deck; the page reads it
// in sentence case, and the date as words.
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
export const metadata = { title: 'Education · The AI Atlas', description: descriptionFor('/education') };

export default async function EducationPage() {
  const admin = await isAdmin();
  const { editing, txt } = await getEditContext();

  return (
    <>
      <section className="wrap" style={{ paddingBottom: 100 }}>
        <PageTop
          pathname="/education"
          label="Education"
          viewer={{ admin, portal: admin }}
          title={
            <Editable
              as="h1"
              k="education.hub.title"
              value={txt('education.hub.title', 'Education')}
              editing={editing}
            />
          }
        />

        <div className="edu-shelf">
          {GUIDES.map((g) => (
            <Link key={g.slug} href={`/education/${g.slug}`} className="edu-book">
              <span className="edu-book-icon" aria-hidden="true"><Icon name="cap" size={20} /></span>
              <span className="edu-book-body">
                <span className="edu-book-meta">{sentence(g.kicker)}, added {dayLabel(g.addedOn)}</span>
                <span className="edu-book-title">{g.title}</span>
                <span className="edu-book-summary">{g.summary}</span>
                <span className="edu-book-tags">
                  {g.topics.map((t) => <span key={t} className="edu-book-tag">{t}</span>)}
                  {g.hasDeck && <span className="badge badge--accent">Slide deck</span>}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
