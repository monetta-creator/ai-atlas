import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import {
  getPaper, getPaperBrief, getPaperConcepts, getPreprintItemForPaper, getConceptDigest, getRelatedPapers, getTargets, listQuestions,
} from '@/lib/data';
import { dateLabel } from '@/lib/format';
import { paperLinks } from '@/lib/research/preprint/core';
import { isTopicSlug } from '@/lib/research/preprint/topics';
import PageTop from '@/components/PageTop';
import PaperReader from '@/components/PaperReader';
import PaperAnalysisButton from '@/components/PaperAnalysisButton';
import PromotePaperButton from '@/components/PromotePaperButton';
import { BriefFoot, BriefPoints, PaperLines } from '@/components/research/Brief';

export const dynamic = 'force-dynamic';
// Hosts the hydrate/analyze/promotion server actions; each must fit the 60s cap.
export const maxDuration = 60;
export const metadata = { title: 'Paper · The AI Atlas' };

const UUID_RE = /^[0-9a-f-]{36}$/i;

// One paper, plainest first: the brief's three bullets (or one plain line),
// the detail from the full text, then the abstract, and last, folded, where
// it touches the Argument Map. The maintainer's marks, rigor prior, notes and
// cached full text are never sent to anyone else.
export default async function PaperPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const [admin, paper, brief] = await Promise.all([isAdmin(), getPaper(id), getPaperBrief(id)]);
  if (!paper || !brief) notFound();
  const { hidden, line } = brief;
  if (!admin && (paper.triage_status !== 'kept' || hidden)) notFound();

  const [item, concepts, digest, targets, related, questions] = await Promise.all([
    getPreprintItemForPaper(id), getPaperConcepts(id), getConceptDigest(), getTargets(), getRelatedPapers(id), listQuestions(),
  ]);
  const partOf = questions.flatMap((q) => {
    const here = q.papers.find((p) => p.id === id);
    return here ? [{ id: q.id, question: q.question, side: here.side === 'a' ? q.side_a : here.side === 'b' ? q.side_b : 'It depends', why: here.why }] : [];
  });

  const x = paper.extraction;
  const detail = x
    ? [
        { label: 'What they claim', text: x.headline_claim },
        { label: 'What they tested', text: x.the_test },
        { label: 'How big the effect is', text: x.effect_size },
        { label: 'What the authors concede', text: x.limitations },
        { label: 'What a skeptic would say', text: x.counterpoint },
        { label: 'What it means for the business of AI', text: x.econ_implication },
      ].filter((r) => r.text)
    : [];

  const onMap = [...targets.claims.map((t) => ({ ...t, href: `/claim/${t.code}` })), ...targets.bridges.map((t) => ({ ...t, href: `/bridge/${t.code}` }))]
    .filter((t) => paper.claim_touches.includes(t.code));
  const nameBySlug = new Map(digest.map((c) => [c.slug, c.name]));
  const terms = [...new Set([...concepts.map((c) => c.slug), ...paper.suggested_concepts])].filter((s) => nameBySlug.has(s)).slice(0, 6);
  const authors = paper.authors.length > 8 ? `${paper.authors.slice(0, 8).join(', ')} and ${paper.authors.length - 8} more` : paper.authors.join(', ');

  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop
        pathname={`/research/${paper.id}`}
        label={(item?.headline ?? paper.title).slice(0, 60)}
        compact
        title={<h1>{item?.headline ?? paper.title}</h1>}
        viewer={{ admin, portal: admin }}
        infoKey="/research/[id]"
        action={<PaperReader arxivId={paper.arxiv_id} url={paper.url} title={paper.title} />}
      >
        {[item ? paper.title : null, paper.published_at ? dateLabel(paper.published_at) : null].filter(Boolean).join(' · ')}
      </PageTop>

      <div className="pp">
        <section style={{ marginBottom: 'var(--space-7)' }}>
          {item ? <BriefPoints item={item} /> : line && <ul className="pp-points"><li><b>The takeaway:</b> {line}</li></ul>}
          <BriefFoot
            links={item?.links ?? paperLinks(paper.arxiv_id, paper.url)}
            topics={item?.topics ?? (isTopicSlug(brief.topic) ? [brief.topic] : [])}
            paperId={paper.id}
            mark={admin ? (hidden ? 'hidden' : paper.review_status === 'tracked' ? 'saved' : null) : undefined}
          />
        </section>

        {partOf.map((q) => (
          <Link key={q.id} href={`/research#q-${q.id}`} className="pp-part">
            <b>{q.question}</b>
            <span>This paper points to &ldquo;{q.side}&rdquo;. {q.why}</span>
          </Link>
        ))}

        {detail.length > 0 && (
          <details className="pp-fold" open={!item}>
            <summary className="disclosure">The detail</summary>
            <dl className="pp-detail">
              {detail.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.text}</dd></div>)}
            </dl>
          </details>
        )}

        {terms.length > 0 && (
          <details className="pp-fold">
            <summary className="disclosure">Terms, explained</summary>
            <p>{terms.map((s, i) => <span key={s}>{i > 0 && ' · '}<Link href={`/concepts/${s}`}>{nameBySlug.get(s)}</Link></span>)}</p>
          </details>
        )}

        {paper.abstract && (
          <details className="pp-fold" open={!item && !detail.length}>
            <summary className="disclosure">The authors&rsquo; abstract</summary>
            <p>{paper.abstract}</p>
            {authors && <p className="pp-line__meta">{authors}</p>}
          </details>
        )}

        {related.length > 0 && (
          <section className="pp-related">
            <h2 className="t-17">Related papers</h2>
            <PaperLines papers={related} showTopic />
          </section>
        )}

        {onMap.length > 0 && (
          <details className="pp-fold">
            <summary className="disclosure">On the Argument Map</summary>
            <ul className="pp-points">
              {onMap.map((t) => <li key={t.code}><Link href={t.href}>{t.statement}</Link></li>)}
            </ul>
          </details>
        )}

        {admin && (
          <details className="pp-fold">
            <summary className="disclosure">Maintainer tools</summary>
            <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
              <PaperAnalysisButton paperId={paper.id} hasExtraction={!!x} />
              {paper.signal_id ? <Link href={`/signals/${paper.signal_id}`}>Open its signal</Link> : <PromotePaperButton paperId={paper.id} />}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
