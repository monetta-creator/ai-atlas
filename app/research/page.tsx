import Link from 'next/link';
import { isAdmin } from '@/lib/auth';
import {
  getField, getIssueDots, getNavCounts, getPreprintIssue, getRunnersUp, getSavedPapers, getTopicShares, listPreprintIssues, listQuestions,
  listTopicNotes, searchPapers, type FieldPaper,
} from '@/lib/data';
import { descriptionFor } from '@/lib/page-info';
import { paperField } from '@/lib/newsletters/art';
import { longDay } from '@/lib/newsletters/layout';
import { issueStrap } from '@/lib/research/preprint/core';
import { dotCaption } from '@/lib/research/preprint/mail';
import { fieldHeadline, trendOf } from '@/lib/research/preprint/questions-core';
import { TOPICS } from '@/lib/research/preprint/topics';
import PageTop from '@/components/PageTop';
import { Button, DocSection, Empty, SearchField } from '@/components/ui';
import { PaperLines } from '@/components/research/Brief';
import FieldChart, { type Lane } from '@/components/research/FieldChart';
import OpenQuestions from '@/components/research/OpenQuestions';
import ReadingPane from '@/components/research/ReadingPane';
import { FIELD_BOX } from '@/components/newsletters/Pictures';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Research · Halftone', description: descriptionFor('/research') };

const FIELD_DAYS = 28;
const DAY_MS = 86_400_000;
const dayAt = (end: string, back: number) => new Date(Date.parse(`${end}T00:00:00Z`) - back * DAY_MS).toISOString().slice(0, 10);
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// The last four weeks as lanes: one per topic, busiest first, with how its
// share of the strong papers has moved.
function lanesFor(field: FieldPaper[], end: string, shares: Awaited<ReturnType<typeof getTopicShares>>, notes: Awaited<ReturnType<typeof listTopicNotes>>): Lane[] {
  const all = shares.reduce((t, s) => ({ recent: t.recent + s.recent, before: t.before + s.before }), { recent: 0, before: 0 });
  const start = Date.parse(`${dayAt(end, FIELD_DAYS - 1)}T00:00:00Z`);
  return TOPICS.map((t) => {
    const s = shares.find((x) => x.topic === t.slug) ?? { recent: 0, before: 0 };
    return {
      slug: t.slug, label: t.label, about: t.about, recent: s.recent,
      trend: trendOf(s.recent, all.recent, s.before, all.before),
      points: (notes.find((n) => n.topic === t.slug)?.points ?? []).slice(0, 3).map((p) => p.text),
      dots: field.filter((p) => p.topic === t.slug).map((p) => [p.id, Math.round((Date.parse(`${p.day}T00:00:00Z`) - start) / DAY_MS), p.score, p.line] as Lane['dots'][number]),
    };
  }).sort((a, b) => b.dots.length - a.dots.length);
}

// Research: today's Preprint, the open questions the papers argue over, the
// field by topic, then what nearly made it and past issues. ?q= searches the
// whole library. Nothing here waits on a person.
export default async function ResearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const sp = await searchParams;
  const query = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? '';
  const admin = await isAdmin();
  const countsP = admin ? getNavCounts().catch(() => null) : Promise.resolve(null);

  // Enter searches the papers; Ask sends the same words to the chat, which
  // answers from the whole library with citations.
  const box = (
    <form action="/research" role="search" className="rh-ask">
      <SearchField name="q" defaultValue={query} placeholder="Search the papers, or ask a question" aria-label="Search the papers, or ask a question" />
      <Button type="submit" size="lg">Search</Button>
      <Button type="submit" size="lg" variant="primary" formAction="/">Ask</Button>
    </form>
  );

  if (query) {
    const results = await searchPapers(query);
    return (
      <section className="wrap rh" style={{ paddingBottom: 100 }}>
        <PageTop pathname="/research" label="Research" viewer={{ admin, portal: admin }} counts={await countsP} title={<h1>Research</h1>} />
        {box}
        <div className="pp">
          <DocSection title={`Papers matching "${query}"`} count={results.length || undefined}>
            {results.length
              ? <PaperLines papers={results} showTopic />
              : <Empty icon="search" title="No papers match">Try fewer or plainer words, or an arXiv number.</Empty>}
          </DocSection>
          <p><Link href="/research">Back to Research</Link></p>
        </div>
      </section>
    );
  }

  const issue = await getPreprintIssue();
  const end = issue?.day ?? new Date().toISOString().slice(0, 10);
  const [past, saved, questions, also, dots, field, shares, notes] = await Promise.all([
    listPreprintIssues(6), admin ? getSavedPapers(12) : Promise.resolve([]), listQuestions(), getRunnersUp(end, 6),
    issue ? getIssueDots(end) : Promise.resolve([]), getField(end, FIELD_DAYS), getTopicShares(end), listTopicNotes(),
  ]);
  const earlier = past.filter((p) => p.day !== issue?.day).slice(0, 5);
  const lanes = lanesFor(field, end, shares, notes);
  const dates = Array.from({ length: FIELD_DAYS }, (_, i) => shortDay(dayAt(end, FIELD_DAYS - 1 - i)));
  const questionOf = (id: string) => {
    const found = questions.find((x) => x.papers.some((p) => p.id === id));
    return found ? { id: found.id, text: found.question } : null;
  };

  return (
    <section className="wrap rh" style={{ paddingBottom: 100 }}>
      <PageTop pathname="/research" label="Research" viewer={{ admin, portal: admin }} counts={await countsP} title={<h1>Research</h1>} />
      {box}

      {issue?.items.length ? (
        <ReadingPane
          date={longDay(issue.day)}
          strap={dots.length >= 50 ? `${issueStrap(issue.items)}. ${dotCaption(dots.length, issue.items.length)}` : `${issueStrap(issue.items)}.`}
          art={dots.length >= 50 ? paperField(dots, FIELD_BOX) : null}
          items={issue.items.map((i) => ({
            paper_id: i.paper_id, headline: i.headline, takeaway: i.takeaway, why: i.why, but: i.but, topics: i.topics, links: i.links, question: questionOf(i.paper_id), compare: i.compare,
          }))}
        />
      ) : (
        <Empty icon="flask" title="The first issue is on its way">A new one comes out every weekday morning.</Empty>
      )}

      {questions.length > 0 && (
        <DocSection title="What the research is arguing about" id="questions">
          <p className="rh-lede">Open questions with good evidence on both sides. Each dot is a paper, placed on the side its result supports.</p>
          <OpenQuestions questions={questions} />
        </DocSection>
      )}

      {field.length > 0 && (
        <DocSection title={fieldHeadline(lanes)} id="topics">
          <p className="rh-lede">The {field.length.toLocaleString('en-US')} strongest papers of the past four weeks, by topic and day. <Link href="/research/frontier">The Frontier map</Link> goes back to the first paper, and lets you move through it.</p>
          <FieldChart
            lanes={lanes} days={FIELD_DAYS} dates={dates} today={issue?.items.map((i) => i.paper_id) ?? []}
            ticks={[0, 7, 14, 21, FIELD_DAYS - 1].map((at) => ({ at, label: dates[at] }))}
          />
        </DocSection>
      )}

      <div className="rh-two">
        {also.length > 0 && <DocSection title="Also worth a look"><PaperLines papers={also} /></DocSection>}
        {earlier.length > 0 && (
          <DocSection title="Past issues">
            <div className="rh-past">
              {earlier.map((p) => (
                <Link key={p.day} href={`/research/brief/${p.day}`} className="pp-line">
                  <span className="pp-line__text">{longDay(p.day)}</span>
                  <span className="pp-line__meta">{p.headlines.slice(0, 2).join('. ')}</span>
                </Link>
              ))}
            </div>
          </DocSection>
        )}
      </div>
      {saved.length > 0 && <DocSection title="Saved" count={saved.length}><PaperLines papers={saved} /></DocSection>}
    </section>
  );
}
