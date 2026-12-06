import Link from 'next/link';
import type { BridgeClaim } from '@/lib/types';
import { DOMAIN_LABEL } from '@/lib/format';
import { Icon, Meter } from '@/components/ui';

// The bridge-claims leaving a question, as rows: code, statement, the two
// domains joined. Confidence (admin only) is the word with its meter.
export default function BridgeBand({
  bridges,
  admin,
}: {
  bridges: BridgeClaim[];
  admin: boolean;
}) {
  if (!bridges.length) return null;
  return (
    <section className="rec-section">
      <header className="rec-section__head"><h2>Bridge-claims connecting out</h2><span className="rec-section__count">{bridges.length}</span></header>
      <div className="rec-bridges">
        {bridges.map((b) => (
          <Link key={b.id} href={`/bridge/${b.code}`} className="rec-bridgerow">
            <span className="rec-bridgerow__tile"><Icon name="bridge" /></span>
            <span className="rec-bridgerow__main">
              <span className="rec-bridgerow__statement"><span className="mono rec-code">{b.code}</span> {b.statement}</span>
              <span className="rec-domains">
                {DOMAIN_LABEL[b.domain_from]}<Icon name="arrowR" size={12} />{DOMAIN_LABEL[b.domain_to]}
                {admin && <Meter label={b.confidence_label} />}
              </span>
            </span>
            <Icon name="chevRight" className="rec-claimrow__chev" />
          </Link>
        ))}
      </div>
    </section>
  );
}
