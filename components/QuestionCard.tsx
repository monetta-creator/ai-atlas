import Link from 'next/link';
import type { QuestionStats } from '@/lib/types';
import { timeAgo, LENS_LABEL } from '@/lib/format';
import { Icon } from '@/components/ui';

// One of the seven questions on /map, as a row in a grouped list: the code
// tile, the question, its one-line summary, and the counts. The contested
// count and last move are personal-layer (admin only).
export default function QuestionCard({ q, admin }: { q: QuestionStats; admin: boolean }) {
  return (
    <Link href={`/q/${q.slug}`} className="rec-qrow">
      <span className="rec-qrow__tile mono">Q{q.sort_order}</span>
      <span className="rec-qrow__main">
        <span className="rec-qrow__title">{q.title}</span>
        {q.summary && <span className="rec-qrow__summary">{q.summary}</span>}
        <span className="rec-qrow__meta">
          <span>{q.claim_count} claims</span>
          <span>{q.stance_count} stances</span>
          {q.evidence_count > 0 && <span>{q.evidence_count.toLocaleString('en-US')} pieces of evidence</span>}
          {q.primary_lens && <span>Lens: {LENS_LABEL[q.primary_lens]}</span>}
          {admin && <span className="rec-qrow__contested">{q.contested_count} contested</span>}
          {admin && q.last_moved && <span>Moved {timeAgo(q.last_moved)}</span>}
        </span>
      </span>
      <Icon name="chevRight" className="rec-qrow__chev" />
    </Link>
  );
}
