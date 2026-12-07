import Link from 'next/link';
import { SAVANT_TOC, SAVANT_TOC_V1 } from '@/lib/savant/types';
import SavantMasthead from './SavantMasthead';

// What a guest sees for a real issue: the masthead, the strapline, the
// issue's own title, and the fixed table of contents as a numbered list.
// Deliberately takes ONLY the title and the format flag as props: Savant is
// key-gated because it can name the companies the intelligence registry
// tracks, so nothing else from the pack or the narrative may reach this
// component, even by accident of a wider prop type.
export default function SavantTeaser({ title, v2 = false }: { title: string; v2?: boolean }) {
  const toc = v2 ? SAVANT_TOC : SAVANT_TOC_V1;
  return (
    <div className="sv-wrap">
      <SavantMasthead />

      <h1 className="sv-teaser-title">{title}</h1>

      <p className="sv-toc-head">In this issue</p>
      <ol className="sv-toc">
        {toc.map((s) => (
          <li key={s.key}>{s.title}</li>
        ))}
      </ol>

      <div className="sv-lockplate">
        <p className="sv-lock-head">Read with an access key</p>
        <p className="sv-lock-body">
          Savant can name the companies the Atlas&apos;s intelligence registry tracks, so the full issue needs an access
          key. Request one, or see what else the Report Portal has published without a key.
        </p>
        <div className="sv-lock-actions">
          <Link href="/datasets/request" className="btn btn--primary btn--sm">Request an Access Key</Link>
          <Link href="/reports" className="btn btn--quiet btn--sm">Report Portal</Link>
        </div>
      </div>
    </div>
  );
}
