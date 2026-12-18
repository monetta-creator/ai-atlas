import Link from 'next/link';
import { isAdmin } from '@/lib/auth';
import {
  getNavCounts, getPreprintIssue, getRunnersUp, getSavedPapers, getTopicCounts, listPreprintIssues, listTopicLeads, searchPapers,
} from '@/lib/data';
import { descriptionFor } from '@/lib/page-info';
import { dateLabel } from '@/lib/format';
import { issueStrap } from '@/lib/research/preprint/core';
import { TOPICS, topicHref } from '@/lib/research/preprint/topics';
import PageTop from '@/components/PageTop';
import { Button, DocSection, Empty, SearchField } from '@/components/ui';
import { BriefItem, PaperLines } from '@/components/research/Brief';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Research · The AI Atlas', description: descriptionFor('/research') };

// Research: today's Preprint first, then what nearly made it, the topics, and
// past issues. ?q= searches the whole library. Nothing here waits on a person.
export default async function ResearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const sp = await searchParams;
  const query = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? '';
  const admin = await isAdmin();
  const countsP = admin ? getNavCounts().catch(() => null) : Promise.resolve(null);

  const search = (
    <form action="/research" role="search" className="pp-search">
      <SearchField name="q" defaultValue={query} placeholder="Search every paper" aria-label="Search every paper" />
      <Button type="submit">Search</Button>
    </form>
  );

  if (query) {
    const results = await searchPapers(query);
    return (
      <section className="wrap" style={{ paddingBottom: 100 }}>
        <PageTop pathname="/research" label="Research" viewer={{ admin, portal: admin }} counts={await countsP} title={<h1>Research</h1>} />
        <div className="pp">
          {search}
          <DocSection title={`Papers matching "${query}"`} count={results.length || undefined}>
            {results.length
              ? <PaperLines papers={results} showTopic />
              : <Empty icon="search" title="No papers match">Try fewer or plainer words, or an arXiv number.</Empty>}
          </DocSection>
          <p><Link href="/research">Back to today&rsquo;s brief</Link></p>
        </div>
      </section>
    );
  }

  const [issue, past, topicCounts, leads, saved] = await Promise.all([
    getPreprintIssue(), listPreprintIssues(6), getTopicCounts(), listTopicLeads(),
    admin ? getSavedPapers(12) : Promise.resolve([]),
  ]);
  const also = issue ? await getRunnersUp(issue.day) : [];
  const savedIds = new Set(saved.map((p) => p.id));
  const earlier = past.filter((p) => p.day !== issue?.day).slice(0, 5);

  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop pathname="/research" label="Research" viewer={{ admin, portal: admin }} counts={await countsP} title={<h1>Preprint</h1>}>
        {issue
          ? `${dateLabel(issue.day)} · ${issueStrap(issue.items)}, chosen from ${issue.papers_considered.toLocaleString('en-US')}`
          : 'The daily AI research brief'}
      </PageTop>
      <div className="pp">
        {search}
        {issue ? (
          <div style={{ marginBottom: 'var(--space-8)' }}>
            {issue.items.map((i) => <BriefItem key={i.paper_id} item={i} mark={admin ? (savedIds.has(i.paper_id) ? 'saved' : null) : undefined} />)}
          </div>
        ) : (
          <Empty icon="flask" title="The first issue is on its way">A new one comes out every weekday morning.</Empty>
        )}

        {also.length > 0 && <DocSection title="Also worth a look"><PaperLines papers={also} /></DocSection>}
        {saved.length > 0 && <DocSection title="Saved" count={saved.length}><PaperLines papers={saved} /></DocSection>}
      </div>

      <DocSection title="Topics" id="topics">
        <div className="pp-topics">
          {TOPICS.map((t) => (
            <Link key={t.slug} href={topicHref(t.slug)} className="pp-topic">
              <span className="pp-topic__name">{t.label}<small>{topicCounts[t.slug] ?? 0} recent</small></span>
              <span className="pp-topic__lead">{leads[t.slug] ?? t.about}</span>
            </Link>
          ))}
        </div>
      </DocSection>

      {earlier.length > 0 && (
        <DocSection title="Past issues">
          <div className="pp-past">
            {earlier.map((p) => (
              <div key={p.day} className="pp-past__day">
                <Link href={`/research/brief/${p.day}`}>{dateLabel(p.day)}</Link>
                <p>{p.headlines.join(' · ')}</p>
              </div>
            ))}
          </div>
        </DocSection>
      )}
    </section>
  );
}
