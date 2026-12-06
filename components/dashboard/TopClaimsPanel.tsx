import Link from 'next/link';
import type { TopClaim } from '@/lib/types';
import { DOMAIN_LABEL } from '@/lib/format';
import { Meter, Tally, fmtCount } from '@/components/ui';

// The claims ledger on /map: claims ranked by attached evidence, each row a
// code, the statement, its domain, and the evidence count with its split
// (numbers beside the bar). Evidence counts are public; the confidence word
// is personal-layer (already stripped via `personal`). Styles: records.css.
export default function TopClaimsPanel({ claims, personal }: { claims: TopClaim[]; personal: boolean }) {
  return (
    <section className="rec-section rec-section--flush">
      <header className="rec-section__head">
        <h2>Most-evidenced claims</h2>
        <span className="rec-section__count">Ranked by evidence attached</span>
      </header>
      {claims.length === 0 ? (
        <p className="rec-empty">No evidence attached to any claim yet.</p>
      ) : (
        <ol className="rec-ledger">
          {claims.map((c) => (
            <li key={c.id}>
              <Link href={`/claim/${encodeURIComponent(c.code)}`} className="rec-ledger__row">
                <span className="mono rec-code rec-ledger__code">{c.code}</span>
                <span className="rec-ledger__main">
                  <span className="rec-ledger__statement">{c.statement}</span>
                  <span className="rec-ledger__meta">
                    {c.domain && <span>{DOMAIN_LABEL[c.domain]}</span>}
                    {personal && c.confidence_label && <Meter label={c.confidence_label} />}
                  </span>
                </span>
                <span className="rec-ledger__fig">
                  <span className="rec-ledger__n">{fmtCount(c.evidence_count)}</span>
                  <span className="rec-ledger__tally"><Tally supports={c.supports} contradicts={c.contradicts} neutral={c.neutral} compact /></span>
                  <span className="rec-ledger__split num" aria-hidden="true">
                    <span className="s">{c.supports}</span>
                    <span className="c">{c.contradicts}</span>
                    <span className="n">{c.neutral}</span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
