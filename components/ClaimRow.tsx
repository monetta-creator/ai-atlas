import Link from 'next/link';
import type { Claim } from '@/lib/types';
import { DOMAIN_LABEL, RESOLVABILITY_LABEL } from '@/lib/format';
import { Badge, Icon, Meter } from '@/components/ui';

// A claim on its question page: the code, the statement, the falsifiable
// test, its domain and resolvability. Confidence (admin only) is the word
// with its meter.
export default function ClaimRow({ claim, admin }: { claim: Claim; admin: boolean }) {
  const showConf = admin && claim.confidence != null;
  return (
    <Link href={`/claim/${encodeURIComponent(claim.code)}`} className="rec-claimrow">
      <span className="mono rec-code rec-claimrow__code">{claim.code}</span>
      <span className="rec-claimrow__main">
        <span className="rec-claimrow__statement">{claim.statement}</span>
        {claim.test && (
          <span className="rec-test rec-test--inline">
            <span className="rec-test__label">Would falsify</span>
            <span>{claim.test}</span>
          </span>
        )}
        {(claim.domain || claim.resolvability || claim.reflexive || showConf) && (
          <span className="rec-claimrow__meta">
            {showConf && <Meter label={claim.confidence_label} />}
            {claim.domain && <Badge>{DOMAIN_LABEL[claim.domain]}</Badge>}
            {claim.resolvability && <Badge>{RESOLVABILITY_LABEL[claim.resolvability]} to resolve</Badge>}
            {claim.reflexive && <Badge tone="accent" icon="retry">Reflexive</Badge>}
          </span>
        )}
      </span>
      <Icon name="chevRight" className="rec-claimrow__chev" />
    </Link>
  );
}
