import { notFound } from 'next/navigation';
import { isAdmin, isPreview } from '@/lib/auth';
import { getQuestion, getQuestionSummaries, getAsOf } from '@/lib/data';
import { LENS_LABEL } from '@/lib/format';
import PageTop from '@/components/PageTop';
import StanceCard from '@/components/StanceCard';
import QuestionMap from '@/components/QuestionMap';
import ClaimRow from '@/components/ClaimRow';
import BridgeBand from '@/components/BridgeBand';
import GenerateSummaryButton from '@/components/GenerateSummaryButton';
import ShareNotice from '@/components/ShareNotice';
import { Badge, ButtonLink, Icon } from '@/components/ui';
import { RecSection } from '@/components/records/RecordParts';

export const dynamic = 'force-dynamic';
// "Summarize state" runs an Anthropic call (Server Action on this page).
export const maxDuration = 60;

export default async function QuestionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const admin = await isAdmin();
  const preview = await isPreview();
  const personal = admin && !preview;
  const [data, asOf] = await Promise.all([getQuestion(slug, personal), getAsOf()]);
  if (!data) notFound();
  const { question, stances, claims, bridges, edges, stanceEvidence } = data;
  const summaryCount = (await getQuestionSummaries(question.id)).length;

  // strongest-opposing stance links (the anti-conspiracy guardrail)
  const opposing: Record<string, string[]> = {};
  const stanceById = Object.fromEntries(stances.map((s) => [s.id, s]));
  for (const e of edges) {
    if (e.from_type === 'stance' && e.to_type === 'stance' && e.relation === 'contradicts') {
      const from = stanceById[e.from_id];
      const to = stanceById[e.to_id];
      if (from && to) {
        (opposing[from.id] ??= []).push(to.code);
        (opposing[to.id] ??= []).push(from.code);
      }
    }
  }

  return (
    <section className="wrap rec-doc rec-doc--wide">
      <PageTop
        pathname={`/q/${question.slug}`}
        label={`Q${question.sort_order}`}
        viewer={{ admin: personal, portal: personal }}
        infoKey="/q"
        compact
        title={
          <div className="rec-head">
            <p className="rec-kicker">
              <Icon name="question" size={14} />Question <span className="mono">Q{question.sort_order}</span>
              {question.primary_lens && <span className="rec-kicker__extra">Lens: {LENS_LABEL[question.primary_lens]}</span>}
              <Badge tone="neutral">Neutral question</Badge>
            </p>
            <h1>{question.title}</h1>
            {question.summary && <p className="rec-lede">{question.summary}</p>}
          </div>
        }
        action={(personal || summaryCount > 0) ? (
          <>
            {summaryCount > 0 && (
              <ButtonLink href={`/q/${question.slug}/summary`} variant="plain" iconEnd="chevRight">
                {personal ? `State Summaries (${summaryCount})` : 'AI State Summary'}
              </ButtonLink>
            )}
            {personal && <GenerateSummaryButton questionId={question.id} slug={question.slug} />}
          </>
        ) : undefined}
      />

      {!personal && <ShareNotice asOf={asOf} />}

      <RecSection title="Stances" count="Candidate answers">
        <div className="rec-stances">
          {stances.map((s) => (
            <StanceCard
              key={s.id}
              stance={s}
              admin={personal}
              opposing={opposing[s.id] ?? []}
              evidence={stanceEvidence[s.id]}
            />
          ))}
        </div>
      </RecSection>

      <RecSection title="How claims bear on stances" aside={<span className="rec-hint">Point at a card to trace its links</span>}>
        <div className="map-legend">
          <span className="k sup"><span className="line" /> Supports</span>
          <span className="k con"><span className="line" /> Contradicts</span>
        </div>
        <QuestionMap stances={stances} claims={claims} edges={edges} admin={personal} />
      </RecSection>

      <RecSection
        title="Claims"
        count={`${claims.length}, each with its falsifiable test`}
        aside={personal ? <ButtonLink href={`/q/${question.slug}/claim/new`} variant="secondary" size="sm" icon="plus">Add Claim</ButtonLink> : undefined}
      >
        <div className="rec-claims">
          {claims.map((c) => (
            <ClaimRow key={c.id} claim={c} admin={personal} />
          ))}
        </div>
      </RecSection>

      <BridgeBand bridges={bridges} admin={personal} />

      <p className="rec-footnote">
        Q{question.sort_order} holds {claims.length} claims, {stances.length} stances and {bridges.length} bridge{bridges.length === 1 ? '' : 's'}.
        Confidence moves are made by hand; the model only proposes.
      </p>
    </section>
  );
}
