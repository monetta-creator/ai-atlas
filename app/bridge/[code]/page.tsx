import { notFound } from 'next/navigation';
import { isAdmin, isPreview } from '@/lib/auth';
import { getBridge, getAsOf, getSignalsTouchingClaim, getPapersForTarget, getThesesForTarget } from '@/lib/data';
import { DOMAIN_LABEL, RESOLVABILITY_LABEL } from '@/lib/format';
import PageTop from '@/components/PageTop';
import ShareNotice from '@/components/ShareNotice';
import { Badge, ButtonLink, Callout, Icon, Meter } from '@/components/ui';
import {
  EvidenceSection, RecList, RecSection, RelatedPapers, RelatedSignals, RelationWord, RationaleHistory, TrackingTheses,
} from '@/components/records/RecordParts';

export const dynamic = 'force-dynamic';

// A bridge-claim as a document (Native, 2026-12-06): the two domains it joins,
// the statement as the title, the test in a callout, the claims that feed it,
// then evidence and the related lists, same grammar as a claim page.
export default async function BridgePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const admin = await isAdmin();
  const preview = await isPreview();
  const personal = admin && !preview;
  const [data, asOf, relatedSignals, relatedPapers, trackingTheses] = await Promise.all([
    getBridge(decodeURIComponent(code), personal),
    getAsOf(),
    getSignalsTouchingClaim(decodeURIComponent(code), personal),
    getPapersForTarget(decodeURIComponent(code)),
    getThesesForTarget(decodeURIComponent(code)),
  ]);
  if (!data) notFound();
  const { bridge, fedBy, evidence, counts, rationales } = data;

  return (
    <section className="wrap rec-doc">
      <PageTop
        pathname={`/bridge/${bridge.code}`}
        label={bridge.code}
        viewer={{ admin: personal, portal: personal }}
        infoKey="/bridge"
        compact
        title={
          <div className="rec-head">
            <p className="rec-kicker"><Icon name="bridge" size={14} />Bridge-claim <span className="mono">{bridge.code}</span></p>
            <h1>{bridge.statement}</h1>
            <div className="rec-meta">
              <span className="rec-domains">
                {DOMAIN_LABEL[bridge.domain_from]}
                <Icon name="arrowR" size={14} />
                {DOMAIN_LABEL[bridge.domain_to]}
              </span>
              {personal && <Meter label={bridge.confidence_label} />}
              {bridge.resolvability && <Badge>{RESOLVABILITY_LABEL[bridge.resolvability]} to resolve</Badge>}
              {bridge.reflexive && <Badge tone="accent" icon="retry">Reflexive</Badge>}
            </div>
          </div>
        }
        action={personal ? (
          <ButtonLink href={`/reports?generate=claim&code=${bridge.code}`} variant="secondary" icon="doc">
            Generate Tear Sheet
          </ButtonLink>
        ) : undefined}
      />

      {!personal && <ShareNotice asOf={asOf} />}

      <Callout label="What would falsify this bridge">
        <p>{bridge.test}</p>
        {bridge.note && <p className="rec-callout-note"><Icon name="flag" size={14} />{bridge.note}</p>}
      </Callout>

      {/* The confidence editor was retired on 2026-12-06 (the maintainer's call: the
          human-commit pages went unused). Confidences and rationales stay in
          the database and still shape answers. */}

      <RecSection title="Fed by claims" count="In either domain">
        <RecList
          items={fedBy.map((f, i) => ({
            key: `${f.claim_code}-${i}`,
            href: `/claim/${encodeURIComponent(f.claim_code)}`,
            lead: <RelationWord relation={f.relation} />,
            text: <><span className="mono rec-code">{f.claim_code}</span> {f.claim_statement}</>,
          }))}
        />
      </RecSection>

      <EvidenceSection evidence={evidence} counts={{ ...counts, neutral: counts.neutral ?? 0 }} admin={personal} />

      <RelatedSignals signals={relatedSignals} admin={personal} />
      {/* reviewed research whose ADVISORY touches name this bridge; papers never write evidence */}
      <RelatedPapers papers={relatedPapers} />
      <TrackingTheses theses={trackingTheses} admin={personal} />

      {personal && <RationaleHistory rationales={rationales} />}
    </section>
  );
}
