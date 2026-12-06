import { notFound } from 'next/navigation';
import { isAdmin, isPreview } from '@/lib/auth';
import { getClaim, getAsOf, getSignalsTouchingClaim, getPapersForTarget, getThesesForTarget } from '@/lib/data';
import { DOMAIN_LABEL, RESOLVABILITY_LABEL, LENS_LABEL } from '@/lib/format';
import PageTop from '@/components/PageTop';
import ShareNotice from '@/components/ShareNotice';
import { Badge, ButtonLink, Callout, Icon, Meter } from '@/components/ui';
import {
  EvidenceSection, RecList, RecSection, RelatedPapers, RelatedSignals, RelationWord, RationaleHistory, TrackingTheses,
} from '@/components/records/RecordParts';

export const dynamic = 'force-dynamic';

// A claim as a document (Native, 2026-12-06): the statement is the title, the
// falsifiable test sits in a callout, then the evidence (counts beside the
// bar, the latest rows), what the claim bears on, the signals and research
// that name it, and (admin) the rationale history. A frame renders its
// distinct organize-only view and is quarantined from evidence.
export default async function ClaimPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const admin = await isAdmin();
  const preview = await isPreview();
  const personal = admin && !preview;
  // One round trip's worth of independent reads (the touching-signals lookup
  // keys on the code we already hold; a frame just discards it below).
  const [data, asOf, touching, touchingPapers, trackingTheses] = await Promise.all([
    getClaim(decodeURIComponent(code), personal),
    getAsOf(),
    getSignalsTouchingClaim(decodeURIComponent(code), personal),
    getPapersForTarget(decodeURIComponent(code)),
    getThesesForTarget(decodeURIComponent(code)),
  ]);
  if (!data) notFound();
  const { claim, lenses, toStances, toBridges, frames, organizes, evidence, counts, rationales } = data;
  // Signal Board entries that name this claim (admin also sees drafts not yet published).
  const relatedSignals = claim.is_frame ? [] : touching;
  // Reviewed research whose advisory touches name this claim (never evidence).
  const relatedPapers = claim.is_frame ? [] : touchingPapers;

  // ---- frame view (organizing belief; quarantined from evidence) ----
  if (claim.is_frame) {
    return (
      <section className="wrap rec-doc">
        <PageTop
          pathname={`/claim/${claim.code}`}
          label={`Frame ${claim.code}`}
          viewer={{ admin: personal, portal: personal }}
          infoKey="/claim"
          compact
          title={
            <div className="rec-head">
              <p className="rec-kicker"><Icon name="layers" size={14} />Frame <span className="mono">{claim.code}</span></p>
              <h1>{claim.statement}</h1>
              <p className="rec-meta">An organizing belief. It groups claims and carries no evidence or test of its own.</p>
            </div>
          }
        />

        {!personal && <ShareNotice asOf={asOf} />}

        {organizes.length > 0 && (
          <RecSection title="Organizes these claims" count={organizes.length}>
            <RecList
              items={organizes.map((c) => ({
                key: c.code,
                href: `/claim/${encodeURIComponent(c.code)}`,
                lead: <span className="mono rec-code">{c.code}</span>,
                text: c.statement,
              }))}
            />
          </RecSection>
        )}
      </section>
    );
  }

  return (
    <section className="wrap rec-doc">
      <PageTop
        pathname={`/claim/${claim.code}`}
        label={`Claim ${claim.code}`}
        viewer={{ admin: personal, portal: personal }}
        infoKey="/claim"
        compact
        title={
          <div className="rec-head">
            <p className="rec-kicker"><Icon name="claim" size={14} />Claim <span className="mono">{claim.code}</span></p>
            <h1>{claim.statement}</h1>
            <div className="rec-meta">
              {personal && <Meter label={claim.confidence_label} />}
              {claim.domain && <Badge>{DOMAIN_LABEL[claim.domain]}</Badge>}
              {claim.resolvability && <Badge>{RESOLVABILITY_LABEL[claim.resolvability]} to resolve</Badge>}
              {claim.reflexive && <Badge tone="accent" icon="retry">Reflexive</Badge>}
              {lenses.length > 0 && <span className="rec-lenses">Lenses: {lenses.map((l) => LENS_LABEL[l]).join(', ')}</span>}
            </div>
          </div>
        }
        action={personal ? (
          <ButtonLink href={`/reports?generate=claim&code=${encodeURIComponent(claim.code)}`} variant="secondary" icon="doc">
            Generate Tear Sheet
          </ButtonLink>
        ) : undefined}
      />

      {!personal && <ShareNotice asOf={asOf} />}

      {claim.test && (
        <Callout label="What would falsify this claim">
          <p>{claim.test}</p>
        </Callout>
      )}

      {claim.domain_note && personal && (
        <p className="rec-note">Seed domain tag: <em>{claim.domain_note}</em></p>
      )}

      {/* The confidence editor was retired on 2026-12-06 (the maintainer's call: the
          human-commit pages went unused). Confidences and rationales stay in
          the database and still shape answers. */}

      <EvidenceSection evidence={evidence} counts={counts} admin={personal} />

      {(toStances.length > 0 || toBridges.length > 0) && (
        <RecSection title="Bears on">
          <RecList
            items={[
              ...toStances.map((s, i) => ({
                key: `s${i}`,
                href: `/q/${s.q_slug}`,
                lead: <RelationWord relation={s.relation} />,
                text: <><span className="mono rec-code">{s.stance_code}</span> {s.stance_title}</>,
              })),
              ...toBridges.map((b, i) => ({
                key: `b${i}`,
                href: `/bridge/${b.bridge_code}`,
                lead: <RelationWord relation={b.relation} />,
                text: <><span className="mono rec-code">{b.bridge_code}</span> {b.bridge_statement}</>,
              })),
            ]}
          />
        </RecSection>
      )}

      {frames.length > 0 && (
        <RecSection title="Organized by frame">
          <RecList
            items={frames.map((f) => ({
              key: f.code,
              href: `/claim/${f.code}`,
              lead: <span className="mono rec-code">{f.code}</span>,
              text: f.statement,
            }))}
          />
        </RecSection>
      )}

      {/* signals on the board that touch this claim (a cross-link, distinct from evidence) */}
      <RelatedSignals signals={relatedSignals} admin={personal} />
      {/* reviewed research whose ADVISORY touches name this claim; papers never write evidence */}
      <RelatedPapers papers={relatedPapers} />
      {/* standing theses whose confirmed mapping includes this claim */}
      <TrackingTheses theses={trackingTheses} admin={personal} />

      {personal && <RationaleHistory rationales={rationales} />}
    </section>
  );
}
