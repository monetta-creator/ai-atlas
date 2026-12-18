import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { getTopicItems, getTopicNote, getTopicPapers } from '@/lib/data';
import { timeAgo } from '@/lib/format';
import { topicOf } from '@/lib/research/preprint/topics';
import PageTop from '@/components/PageTop';
import { DocSection, Empty } from '@/components/ui';
import { BriefItem, PaperLines } from '@/components/research/Brief';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const t = topicOf((await params).slug);
  return { title: `${t ? t.label : 'Topic'} · Research · The AI Atlas`, description: t?.about };
}

// One topic: what we know now, then the papers behind it.
export default async function TopicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const topic = topicOf(slug);
  if (!topic) notFound();
  const [admin, note, items, papers] = await Promise.all([isAdmin(), getTopicNote(slug), getTopicItems(slug), getTopicPapers(slug)]);

  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop pathname={`/research/topics/${slug}`} label={topic.label} viewer={{ admin, portal: admin }} infoKey="/research">
        {topic.about}
      </PageTop>
      <div className="pp">
        {note && note.points.length > 0 && (
          <section className="pp-note">
            <h2>What we know now<small>updated {timeAgo(note.updated_at)}</small></h2>
            <ul className="pp-points">
              {note.points.map((p) => (
                <li key={p.text}>
                  {p.text}
                  <span className="pp-cites">
                    {p.paper_ids.map((id, i) => <Link key={id} href={`/research/${id}`} aria-label={`Source ${i + 1}`}>[{i + 1}]</Link>)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {items.length > 0 && (
          <DocSection title="From the brief">
            {items.map((i) => <BriefItem key={i.paper_id} item={i} />)}
          </DocSection>
        )}
        {papers.length > 0 && <DocSection title="More papers"><PaperLines papers={papers} /></DocSection>}
        {!note && !items.length && !papers.length && (
          <Empty icon="flask" title="Nothing here yet">Papers on this topic show up as the daily brief finds them.</Empty>
        )}
      </div>
    </section>
  );
}
