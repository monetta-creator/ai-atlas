import Link from 'next/link';
import type { PaperLine, PreprintItem } from '@/lib/data';
import { topicHref, topicLabel } from '@/lib/research/preprint/topics';
import { dateLabel } from '@/lib/format';
import { CompareBars } from '@/components/newsletters/CompareBars';
import PaperMarks from './PaperMarks';

// Preprint's reading pieces (server components): one item, a list of papers
// as plain sentences, and the line of links and topics they share.

export function BriefPoints({ item }: { item: Pick<PreprintItem, 'takeaway' | 'why' | 'but'> }) {
  return (
    <ul className="pp-points">
      <li><b>The takeaway:</b> {item.takeaway}</li>
      <li><b>Why it matters:</b> {item.why}</li>
      <li><b>Yes, but:</b> {item.but}</li>
    </ul>
  );
}

export function BriefFoot({ links, topics, paperId, mark }: {
  links: PreprintItem['links']; topics: string[]; paperId?: string; mark?: 'saved' | 'hidden' | null;
}) {
  return (
    <div className="pp-foot">
      {links.length > 0 && (
        <span className="pp-foot__links">
          <b>Go deeper:</b>
          {links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>)}
        </span>
      )}
      {topics.length > 0 && (
        <span className="pp-foot__topics">
          {topics.map((t) => <Link key={t} href={topicHref(t)}>{topicLabel(t)}</Link>)}
        </span>
      )}
      {paperId && mark !== undefined && <PaperMarks paperId={paperId} mark={mark} />}
    </div>
  );
}

export function BriefItem({ item, mark }: { item: PreprintItem; mark?: 'saved' | null }) {
  return (
    <article className="pp-item" id={`p${item.position}`}>
      <h2><Link href={`/research/${item.paper_id}`}>{item.headline}</Link></h2>
      <BriefPoints item={item} />
      <CompareBars compare={item.compare} />
      <BriefFoot links={item.links} topics={item.topics} paperId={item.paper_id} mark={mark} />
    </article>
  );
}

// A paper as one sentence a reader can act on; its own title sits beneath.
export function PaperLines({ papers, showTopic = false }: { papers: PaperLine[]; showTopic?: boolean }) {
  return (
    <div className="pp-lines">
      {papers.map((p) => {
        const text = p.headline ?? p.line;
        const meta = [
          text ? p.title : null,
          showTopic && p.topic && p.topic !== 'other' ? topicLabel(p.topic) : null,
          p.published_at ? dateLabel(p.published_at) : null,
        ].filter(Boolean);
        return (
          <Link key={p.id} href={`/research/${p.id}`} className="pp-line">
            <span className="pp-line__text">{text ?? p.title}</span>
            <span className="pp-line__meta">{meta.join(' · ')}</span>
          </Link>
        );
      })}
    </div>
  );
}
