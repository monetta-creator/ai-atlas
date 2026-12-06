import { notFound } from 'next/navigation';
import { isAdmin, isPreview } from '@/lib/auth';
import { getConcept, getAsOf, getPapersForConcept } from '@/lib/data';
import { CONCEPT_STATUS_LABEL } from '@/lib/format';
import PageTop from '@/components/PageTop';
import ShareNotice from '@/components/ShareNotice';
import { Badge, ButtonLink, Icon, Meter } from '@/components/ui';
import { RecList, RecSection } from '@/components/records/RecordParts';

export const dynamic = 'force-dynamic';

export default async function ConceptPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const admin = await isAdmin();
  const preview = await isPreview();
  const personal = admin && !preview;
  const data = await getConcept(decodeURIComponent(slug), personal);
  if (!data) notFound();
  const { concept, prerequisites, dependents, claims } = data;
  const asOf = await getAsOf();
  // Recent research is part of the admin-first research surface (/research is gated),
  // so the pane renders for the admin only until that surface goes public.
  const papers = personal ? await getPapersForConcept(concept.slug) : [];

  const paragraphs = (concept.explanation ?? '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const contested = concept.status === 'contested';
  return (
    <section className="wrap rec-doc">
      <PageTop
        pathname={`/concepts/${concept.slug}`}
        label={concept.name}
        viewer={{ admin: personal, portal: personal }}
        infoKey="/concepts/[slug]"
        compact
        title={
          <div className="rec-head">
            <p className="rec-kicker"><Icon name="bulb" size={14} />Concept <span className="mono">{concept.slug}</span></p>
            <h1>{concept.name}</h1>
            {concept.short_definition && <p className="rec-lede">{concept.short_definition}</p>}
          </div>
        }
        action={
          personal && (
            <ButtonLink href={`/concepts/${concept.slug}/edit`} variant="secondary" icon="pencil">Edit</ButtonLink>
          )
        }
      />

      {!personal && <ShareNotice asOf={asOf} />}

      {/* the settled/contested marker: the distinction the scaffold exists to surface */}
      <div className="concept-status-panel" data-status={concept.status}>
        <span className="clabel"><Icon name={contested ? 'warning' : 'checkCircle'} size={14} />{CONCEPT_STATUS_LABEL[concept.status]}</span>
        <p>
          {contested
            ? 'The definition itself is disputed: what this term refers to depends on who is using it. Read any argument that leans on it twice.'
            : 'Broad technical consensus on what this term means. Disagreements that invoke it are about the world, not the word.'}
        </p>
      </div>

      {paragraphs.length > 0 && (
        <RecSection title="What it is">
          <div className="rec-prose">
            {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
          </div>
        </RecSection>
      )}

      {prerequisites.length > 0 && (
        <RecSection title="Understand first">
          <RecList items={prerequisites.map((c) => ({ key: c.id, href: `/concepts/${c.slug}`, lead: <Icon name="bulb" size={14} />, text: <><span className="rec-conceptname">{c.name}</span> <span className="c-2">{c.short_definition}</span></> }))} />
        </RecSection>
      )}

      {dependents.length > 0 && (
        <RecSection title="Builds toward">
          <RecList items={dependents.map((c) => ({ key: c.id, href: `/concepts/${c.slug}`, lead: <Icon name="bulb" size={14} />, text: <><span className="rec-conceptname">{c.name}</span> <span className="c-2">{c.short_definition}</span></> }))} />
        </RecSection>
      )}

      {claims.length > 0 && (
        <RecSection title="On the Argument Map">
          <RecList
            items={claims.map((c) => ({
              key: `${c.type}:${c.code}`,
              href: c.href,
              lead: <span className="rec-kicker"><Icon name={c.type === 'bridge_claim' ? 'bridge' : 'claim'} size={14} /><span className="mono">{c.code}</span></span>,
              text: c.statement,
              end: personal && (c.unresolved || c.confidence_label) ? (
                <span className="rec-meta">
                  {c.unresolved && <Badge tone="warning">Unresolved</Badge>}
                  {c.confidence_label && <Meter label={c.confidence_label} />}
                </span>
              ) : undefined,
            }))}
          />
        </RecSection>
      )}

      {papers.length > 0 && (
        <RecSection title="Recent research">
          <RecList
            items={papers.map((p) => ({
              key: p.id,
              href: `/research/${p.id}`,
              lead: <span className="mono rec-code">{p.arxiv_id ?? 'paper'}</span>,
              text: p.headline ?? p.title,
              end: p.published_at ? <span className="rec-date">{p.published_at}</span> : undefined,
            }))}
          />
        </RecSection>
      )}
    </section>
  );
}
