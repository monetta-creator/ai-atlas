import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin, isPreview } from '@/lib/auth';
import { getSignal, getSource, getRelatedSignals } from '@/lib/data';
import { getAskClientData } from '@/lib/ask/retrieve';
import { dateLabel, DOMAIN_LABEL, confidenceText } from '@/lib/format';
import { publishSignalAction, deleteSignalAction, archiveSignalAction, unarchiveSignalAction } from '@/lib/actions';
import PageTop from '@/components/PageTop';
import { LensBadges, SignificanceTag, EvidenceTypeTag } from '@/components/SignalBadges';
import RelatedSignalsTable from '@/components/RelatedSignalsTable';
import { SignalBriefSection, SignalCounterpointSection } from '@/components/SignalBriefView';
import GenerateSignalAnalysisButton from '@/components/GenerateSignalAnalysisButton';
import GenerateDossierButton from '@/components/GenerateDossierButton';
import DossierView from '@/components/DossierView';
import AskAtlas from '@/components/AskAtlas';
import { Badge, Dir, DocSection, Icon } from '@/components/ui';

export const dynamic = 'force-dynamic';
// The page hosts AI server actions (Generate analysis, Generate dossier).
export const maxDuration = 60;

export default async function SignalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await isAdmin();
  const preview = await isPreview();
  const personal = admin && !preview;

  const [data, validIds] = await Promise.all([
    getSignal(id, personal),
    personal ? getAskClientData() : Promise.resolve(null),
  ]);
  if (!data) notFound();
  const { signal, touches } = data;

  // The proxy lets guests reach /signals/<id>; a draft must still 404 for them.
  if (!signal.is_published && !personal) notFound();

  // The dependent second wave: related signals need the touches, the source
  // dossier needs the source id. Both admin-relevant reads run concurrently.
  const [related, srcData] = await Promise.all([
    getRelatedSignals(signal.id, signal.claim_touches, personal),
    personal && signal.source_id ? getSource(signal.source_id) : Promise.resolve(null),
  ]);
  const dossier = srcData?.source.dossier ?? null;

  const date = dateLabel(signal.published_at);
  const site = (() => { try { return signal.source_url ? new URL(signal.source_url).hostname.replace(/^www\./, '') : null; } catch { return null; } })();
  const back = `/signals/${signal.id}`;

  return (
    <>
      <section className="wrap">
        <PageTop
          pathname={`/signals/${signal.id}`}
          label={signal.title.length > 60 ? `${signal.title.slice(0, 60)}…` : signal.title}
          viewer={{ admin: personal, portal: personal }}
          infoKey="/signals/[id]"
          title={null}
        />

        <article className="document sig-doc">
          <header className="document__head">
            <div className="signal-top">
              <SignificanceTag significance={signal.significance} />
              <LensBadges lenses={signal.lenses} />
              <EvidenceTypeTag evidenceType={signal.evidence_type} />
              {personal && !signal.is_published && (
                <Badge tone="warning">{signal.archived_at ? 'Archived' : 'Draft'}</Badge>
              )}
              {personal && signal.origin === 'pipeline' && <Badge tone="accent">Pipeline</Badge>}
              {personal && signal.origin === 'manual' && <Badge>Manual</Badge>}
              {personal && signal.drafted_by && (
                <Badge title="Model that drafted this signal (the analysis A/B stamp)"><span className="mono">{signal.drafted_by}</span></Badge>
              )}
            </div>
            <h1 className="t-28">{signal.title}</h1>
            <div className="document__meta">
              {date && <span className="num">{date}</span>}
              {signal.source_title && (
                signal.source_url ? (
                  <a href={signal.source_url} target="_blank" rel="noopener noreferrer" className="link" title={signal.source_title}>
                    {site ?? signal.source_title}<Icon name="open" size={12} />
                  </a>
                ) : <span>{signal.source_title}</span>
              )}
              <span>{touches.length === 0 ? 'Not on the map yet' : `Touches ${touches.length} record${touches.length === 1 ? '' : 's'}`}</span>
            </div>
            {personal && (
              <div className="document__actions signal-admin-row">
                <form action={publishSignalAction}>
                  <input type="hidden" name="id" value={signal.id} />
                  <input type="hidden" name="publish" value={signal.is_published ? '0' : '1'} />
                  <input type="hidden" name="redirect_to" value={back} />
                  <button type="submit" className={signal.is_published ? 'btn btn--sm' : 'btn btn--primary btn--sm'}>
                    {signal.is_published ? 'Unpublish' : 'Publish'}
                  </button>
                </form>
                <Link href={`/signals/${signal.id}/edit`} className="btn btn--sm">Edit</Link>
                {!signal.is_published && (
                  <form action={signal.archived_at ? unarchiveSignalAction : archiveSignalAction}>
                    <input type="hidden" name="id" value={signal.id} />
                    <input type="hidden" name="redirect_to" value={back} />
                    <button type="submit" className="btn btn--sm">{signal.archived_at ? 'Unarchive' : 'Archive'}</button>
                  </form>
                )}
                <form action={deleteSignalAction}>
                  <input type="hidden" name="id" value={signal.id} />
                  <button type="submit" className="btn btn--danger btn--sm">Delete</button>
                </form>
              </div>
            )}
          </header>

          {signal.summary && <p className="sig-lede">{signal.summary}</p>}

          {/* Claims and bridges this signal bears on. The direction is public;
              the confidence word and the model's reason are the admin's. */}
          <DocSection title="On the map" count={touches.length ? `${touches.length} record${touches.length === 1 ? '' : 's'}` : undefined}>
            {touches.length === 0 ? (
              <p className="c-3 ui">Not yet linked to any claim or bridge-claim.</p>
            ) : (
              <div className="sig-touches">
                {touches.map((t) => {
                  if (t.unresolved) {
                    return (
                      <div key={t.code} className="sig-touch" data-unresolved="">
                        <span className="sig-touch__code">{t.code}</span>
                        <span className="sig-touch__stmt">{t.statement}</span>
                        <span className="sig-touch__meta"><span style={{ color: 'var(--critical-text)' }}>Unresolved code</span></span>
                      </div>
                    );
                  }
                  return (
                    <Link key={t.code} href={t.href} className="sig-touch">
                      <span className="sig-touch__code">{t.code}</span>
                      <span className="sig-touch__stmt">{t.statement}</span>
                      <span className="sig-touch__meta">
                        <span>{t.type === 'bridge_claim' ? 'Bridge' : 'Claim'}</span>
                        {t.direction && <Dir direction={t.direction} />}
                        {t.domain && <span>{DOMAIN_LABEL[t.domain]}</span>}
                        {personal && t.confidence_label && <span>{confidenceText(t.confidence_label)}</span>}
                      </span>
                      {personal && t.reason && <p className="sig-touch__reason">{t.reason}</p>}
                    </Link>
                  );
                })}
              </div>
            )}
          </DocSection>

          {/* Cached AI deep-dive and the opposing read. Public (the admin generates). */}
          {signal.brief && <SignalBriefSection brief={signal.brief} />}
          {signal.counterpoint && <SignalCounterpointSection counterpoint={signal.counterpoint} />}

          {/* Other tracked signals on the same claims. Public. */}
          {related.length > 0 && (
            <DocSection title="In context" count={`${related.length} other signal${related.length === 1 ? '' : 's'} on the same claims`}>
              <RelatedSignalsTable signals={related} />
            </DocSection>
          )}

          {/* Admin analyst tools: the cached analysis, the source dossier, and
              a grounded Ask over this signal. */}
          {personal && (
            <DocSection title="Analyst tools">
              <div className="flex items-center flex-wrap gap-3">
                <GenerateSignalAnalysisButton
                  signalId={signal.id}
                  hasAnalysis={Boolean(signal.brief || signal.counterpoint)}
                />
                {signal.source_id && (
                  <GenerateDossierButton
                    sourceId={signal.source_id}
                    hasDossier={Boolean(dossier)}
                    redirectTo={back}
                  />
                )}
              </div>
              {validIds && (
                <div className="sig-ask">
                  <h3 className="t-13" style={{ fontWeight: 600 }}>Ask this signal</h3>
                  <p className="c-3 t-12">Answers are grounded only in this signal, its source, and the claims it touches.</p>
                  <AskAtlas
                    validIds={validIds}
                    endpoint={`/api/signals/${signal.id}/ask`}
                    placeholder="Ask about this development, for example: what is the strongest evidence here, and what is left unresolved?"
                  />
                </div>
              )}
              {dossier && (
                <div className="sig-ask">
                  <h3 className="t-13" style={{ fontWeight: 600 }}>Source dossier</h3>
                  <DossierView dossier={dossier} />
                </div>
              )}
            </DocSection>
          )}
        </article>
      </section>
    </>
  );
}
