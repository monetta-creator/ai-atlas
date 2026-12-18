import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { getIssueDots, getPreprintIssue, getPreprintNeighbours } from '@/lib/data';
import { paperField } from '@/lib/newsletters/art';
import { longDay } from '@/lib/newsletters/layout';
import { dotCaption } from '@/lib/research/preprint/mail';
import { FIELD_BOX, FieldPicture, NameMark } from '@/components/newsletters/Pictures';
import { dateLabel } from '@/lib/format';
import { issueStrap } from '@/lib/research/preprint/core';
import PageTop from '@/components/PageTop';
import { BriefItem } from '@/components/research/Brief';

export const dynamic = 'force-dynamic';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (s: string) => DAY_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export async function generateMetadata({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  return { title: `Preprint${isDay(day) ? `, ${dateLabel(day)}` : ''} · Halftone` };
}

// One past issue of Preprint.
export default async function PreprintIssuePage({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!isDay(day)) notFound();
  const [admin, issue, near, dots] = await Promise.all([isAdmin(), getPreprintIssue(day), getPreprintNeighbours(day), getIssueDots(day).catch(() => [])]);
  if (!issue) notFound();
  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop pathname={`/research/brief/${day}`} label={dateLabel(day) ?? day} viewer={{ admin, portal: admin }} title={<h1>{dateLabel(day)}</h1>} infoKey="/research" />
      <header className="rh-pane rh-pane--past">
        <div className="rh-pane__top">
          {dots.length >= 50 && <FieldPicture field={paperField(dots, FIELD_BOX)} />}
          <p className="rh-pane__name"><NameMark name="preprint" /><span className="nl-sr">Preprint</span></p>
          <p className="rh-pane__date">{longDay(day)}</p>
          <p className="rh-pane__strap">{issueStrap(issue.items)}. {dots.length >= 50 && dotCaption(dots.length, issue.items.length)}</p>
        </div>
      </header>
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
