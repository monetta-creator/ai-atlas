import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { getPreprintIssue, getPreprintNeighbours } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import { issueStrap } from '@/lib/research/preprint/core';
import PageTop from '@/components/PageTop';
import { BriefItem } from '@/components/research/Brief';

export const dynamic = 'force-dynamic';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (s: string) => DAY_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export async function generateMetadata({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  return { title: `Preprint${isDay(day) ? `, ${dateLabel(day)}` : ''} · The AI Atlas` };
}

// One past issue of Preprint.
export default async function PreprintIssuePage({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!isDay(day)) notFound();
  const [admin, issue, near] = await Promise.all([isAdmin(), getPreprintIssue(day), getPreprintNeighbours(day)]);
  if (!issue) notFound();
  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop pathname={`/research/brief/${day}`} label={dateLabel(day) ?? day} viewer={{ admin, portal: admin }} title={<h1>Preprint, {dateLabel(day)}</h1>} infoKey="/research">
        {issueStrap(issue.items)}, chosen from {issue.papers_considered.toLocaleString('en-US')}
      </PageTop>
      <div className="pp">
        {issue.items.map((i) => <BriefItem key={i.paper_id} item={i} />)}
        <nav className="pp-pager" aria-label="Other issues">
          {near.prev ? <Link href={`/research/brief/${near.prev}`}>Earlier: {dateLabel(near.prev)}</Link> : <span />}
          {near.next ? <Link href={`/research/brief/${near.next}`}>Later: {dateLabel(near.next)}</Link> : <Link href="/research">Today</Link>}
        </nav>
      </div>
    </section>
  );
}
