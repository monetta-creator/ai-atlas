'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { toPeekId, type CitationKind, type ParsedCode, type ValidIdsPlain, type SignalMap } from '@/lib/ask/verify';
import type { PeekKind } from '@/lib/ask/search';
import type { Lane } from '@/lib/ask/lanes';
import { LANE_LABEL } from '@/lib/ask/lanes';
import type { AskConvo, FieldReportState } from '@/components/ask/store';
import { renderAnswer } from '@/components/ask/answer';
import AskStarters from '@/components/ask/AskStarters';
import AskVerify from '@/components/ask/AskVerify';
import AskCost from '@/components/ask/AskCost';
import AskViews from '@/components/ask/AskViews';
import AskActivity, { type Opener } from '@/components/ask/AskActivity';
import type { Activity } from '@/lib/ask/activity';
import { Icon } from '@/components/ui/icons';
import type { V2Decision } from '@/lib/ask/v2-events';
import { formatTurnCost } from '@/lib/llm/models';
import AskDatasetCard, { type DatasetSuggestionMeta } from '@/components/datasets/AskDatasetCard';
import EnhanceCard from '@/components/ask/EnhanceCard';
import FieldReportPlanCard from '@/components/ask/FieldReportPlanCard';
import FieldReportRunCard from '@/components/ask/FieldReportRunCard';
import FieldReportResultCard from '@/components/ask/FieldReportCard';
import { fieldReportContext } from '@/components/ask/field-report-context';

const DATASET_TOKEN = /\[dataset\s+([a-z0-9-]+)\]/gi;

// Compact label for a web-source link: the bare host.
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

// The v2 recommendation chip: what the Atlas picked (or recommended when the
// person chose by hand), with the reason, web state and budget note on hover.
function DecisionChip({ d }: { d: V2Decision }) {
  const cost = formatTurnCost(d.estUsd);
  const text = d.auto || d.recommended === d.model
    ? `${d.auto ? 'Auto' : 'You picked'} · ${d.label} · ${cost}`
    : `You picked ${d.label} · Halftone recommends ${d.recommendedLabel}`;
  const tip = [d.reason, `web ${d.web ? 'on' : 'off'}`, d.budget?.message].filter(Boolean).join(' · ');
  return <span className="ask-decision" title={tip}>{text}</span>;
}

// CitationKind -> peek kind; signal, paper, item, fact and report tags
// additionally resolve through the message's own frozen map (via toPeekId)
// before the peek opens.
const KIND_TO_PEEK: Record<CitationKind, PeekKind> = {
  claim: 'claim', bridge: 'bridge', stance: 'stance', Q: 'question', concept: 'concept', signal: 'signal',
  paper: 'paper', thread: 'thread', item: 'item', fact: 'fact', report: 'report', history: 'history',
};
const MAP_KINDS = new Set<CitationKind>(['signal', 'paper', 'item', 'fact', 'report', 'history']);

// The message thread. Auto-scroll stays pinned to the bottom while streaming
// unless the reader scrolled up (tracked in a ref from the scroll handler;
// the ref is only read inside the effect, per the React Compiler rules).
export default function AskThread({
  convo, streaming, frPlanning, draft, draftMap, draftSteps, draftActivity, draftLane, validIds, datasets,
  admin, canVerify, verifyingIndex, greeting,
  onPickStarter, onRegenerate, onGenerate, onCite, onVerify, onFieldReportUpdate, onEditQuestion,
}: {
  convo: AskConvo | null;
  streaming: boolean;
  frPlanning?: boolean; // a Field Report plan request is in flight (2026-09-28)
  draft: string;
  draftMap: SignalMap;
  draftSteps: string[];
  draftActivity?: Activity | null; // the live turn's activity (lib/ask/activity.ts)
  draftLane?: Lane;
  validIds: ValidIdsPlain;
  datasets: DatasetSuggestionMeta[];
  locked: boolean;
  admin: boolean;
  canVerify: boolean;
  verifyingIndex: number | null;
  greeting?: string; // the empty state's headline (lib/ask/home.ts greetingFor)
  onPickStarter: (q: string) => void;
  onRegenerate: () => void;
  onGenerate: () => void;
  onCite?: (kind: PeekKind, id: string, msgIndex?: number) => void;
  onVerify: (index: number) => void;
  onFieldReportUpdate: (msgIndex: number, patch: Partial<FieldReportState>) => void;
  onEditQuestion?: (question: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);

  const messageCount = convo?.messages.length ?? 0;
  const stepCount = draftSteps.length;
  const actTick = draftActivity ? draftActivity.thinking.length + draftActivity.steps.length + draftActivity.found.length : 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (el && pinnedRef.current) el.scrollTop = el.scrollHeight;
  }, [messageCount, draft, streaming, stepCount, actTick]);

  // Strip verified dataset tokens from the live draft so they never flash as
  // raw text; unknown slugs stay visible (they read as prose and get flagged).
  // Bold markers stay: the renderer turns **span** into <strong>.
  const liveDraft = draft.replace(DATASET_TOKEN, (m, slug: string) =>
    datasets.some((d) => d.slug === slug) ? '' : m
  );

  // A found record opens in the inspector once it resolves: codes and slugs
  // at once, S/P/I/X/R/H tags through the turn's tag map.
  const openerFor = (map: SignalMap, msgIndex?: number): Opener | undefined =>
    onCite
      ? (f) => {
          const ck = (f.kind === 'question' ? 'Q' : f.kind) as CitationKind;
          if (!(ck in KIND_TO_PEEK)) return null;
          if (MAP_KINDS.has(ck)) {
            const raw = map[f.id];
            return raw ? () => onCite(KIND_TO_PEEK[ck], toPeekId(ck, raw), msgIndex) : null;
          }
          return () => onCite(KIND_TO_PEEK[ck], f.id, msgIndex);
        }
      : undefined;

  const last = convo?.messages[convo.messages.length - 1];
  const showGenerate = !!convo && !streaming && last?.role === 'user';
  const showRegenerate =
    !!convo && !streaming && last?.role === 'assistant' && !last.error && !last.stopped && !last.fieldReport;

  return (
    <div
      className="ask-thread"
      ref={scrollRef}
      onScroll={(e) => {
        const el = e.currentTarget;
        pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}
    >
      {!convo ? (
        <div className="ask-thread-inner">
          <AskStarters greeting={greeting} />
        </div>
      ) : (
        <div className="ask-thread-inner">
          {convo.messages.map((m, i) => {
            if (m.role === 'user') {
              return (
                <div key={i}>
                  <div className="ask-msg--user">{m.content}</div>
                  {m.enhanced && <EnhanceCard card={m.enhanced} onEdit={onEditQuestion} />}
                </div>
              );
            }
            if (m.fieldReport) {
              const fr = m.fieldReport;
              const update = (patch: Partial<FieldReportState>) => onFieldReportUpdate(i, patch);
              if (fr.stage === 'error') {
                return (
                  <div key={i} className="fr-card fr-error-card">
                    <p className="fr-kicker">Field Report</p>
                    <p className="fr-error">{fr.error ?? 'Something went wrong. Please try again.'}</p>
                  </div>
                );
              }
              if (fr.stage === 'plan' && fr.plan) {
                let question = '';
                for (let j = i - 1; j >= 0; j--) {
                  if (convo.messages[j].role === 'user') { question = convo.messages[j].content; break; }
                }
                return (
                  <FieldReportPlanCard
                    key={fr.runId}
                    runId={fr.runId}
                    plan={fr.plan}
                    estimates={fr.estimates}
                    capRoomUsd={fr.capRoomUsd}
                    question={question}
                    context={fieldReportContext(convo, i)}
                    onUpdate={update}
                  />
                );
              }
              if (fr.stage === 'run' && fr.jobId) {
                return (
                  <FieldReportRunCard
                    key={fr.jobId}
                    runId={fr.runId}
                    jobId={fr.jobId}
                    plan={fr.plan}
                    size={fr.size}
                    onUpdate={update}
                  />
                );
              }
              if (fr.stage === 'done' && fr.report) {
                return (
                  <FieldReportResultCard
                    key={i}
                    report={fr.report}
                    admin={admin}
                    onPublishedChange={(isPublished) => update({ report: { ...fr.report!, isPublished } })}
                  />
                );
              }
              // A stage/data mismatch (a truncated or corrupted stored message):
              // fall through to the ordinary error line rather than crash.
              return (
                <div key={i} className="fr-card fr-error-card">
                  <p className="fr-kicker">Field Report</p>
                  <p className="fr-error">This report could not be displayed. Please try again.</p>
                </div>
              );
            }
            const map = m.signalMap ?? {};
            const lane = (
              <>
                {m.lane && <span className="ask-lane" data-lane={m.lane}>{LANE_LABEL[m.lane]}</span>}
                {m.skill && <span className="ask-skill" title={m.skill.title}>{m.skill.kind === 'agent' ? '@' : '/'}{m.skill.slug}</span>}
              </>
            );
            if (m.decline) {
              const d = m.decline;
              return (
                <div key={i}>
                  {lane}
                  <div className="ask-decline">
                    <p className="ask-decline-headline">{d.headline}</p>
                    <p className="ask-decline-body">{d.body}</p>
                    {d.questions.length > 0 && (
                      <div className="ask-decline-qs">
                        {d.questions.map((q, j) => (
                          <Link key={j} href={q.href} className="ask-decline-q">
                            <span aria-hidden="true">›</span> {q.title}
                          </Link>
                        ))}
                      </div>
                    )}
                    {d.starters.length > 0 && (
                      <div className="ask-decline-starters">
                        {d.starters.map((s, j) => (
                          <button key={j} type="button" className="chip" onClick={() => onPickStarter(s)}>
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            }
            const citeOpts = {
              ...(onCite
                ? {
                    onCite: (c: ParsedCode) => {
                      if (MAP_KINDS.has(c.kind)) {
                        const raw = map[c.id];
                        if (raw) onCite(KIND_TO_PEEK[c.kind], toPeekId(c.kind, raw), i);
                        return;
                      }
                      onCite(KIND_TO_PEEK[c.kind], c.id, i);
                    },
                  }
                : {}),
              webSourced: !!m.webSources?.length,
              webSources: m.webSources,
            };
            const { nodes, unverified } = renderAnswer(m.content, validIds, map, citeOpts);
            return (
              <div key={i}>
                {lane}
                {m.decision && <DecisionChip d={m.decision} />}
                {m.activity ? (
                  <AskActivity activity={m.activity} live={false} opener={openerFor(map, i)} />
                ) : m.steps && m.steps.length > 0 && (
                  <details className="ask-steps">
                    <summary>Research · {m.steps.length} step{m.steps.length === 1 ? '' : 's'}</summary>
                    <ol>
                      {m.steps.map((s, j) => <li key={j}>{s}</li>)}
                    </ol>
                  </details>
                )}
                {m.views && m.views.length > 0 && (
                  <AskViews views={m.views} renderCite={(label) => renderAnswer(label, validIds, map, citeOpts)} />
                )}
                <div className="ask-msg--assistant" style={m.error ? { color: 'var(--faint-ink)' } : undefined}>
                  {nodes}
                </div>
                {m.stopped && (
                  <p style={{ fontSize: 11.5, color: 'var(--faint-ink)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                    stopped
                  </p>
                )}
                {m.webSources && m.webSources.length > 0 && (
                  <div className="ask-sources" role="group" aria-label="Web sources">
                    <span className="ask-sources__label">Sources</span>
                    {m.webSources.map((s, j) => (
                      <a key={j} href={s.url} target="_blank" rel="noopener noreferrer" className="ask-source" title={s.title}>
                        <Icon name="globe" size={12} />
                        <span className="ask-source__host">{hostOf(s.url)}</span>
                        <span className="ask-source__title">{s.title}</span>
                      </a>
                    ))}
                  </div>
                )}
                {m.verify && <AskVerify report={m.verify} />}
                {m.cost && <AskCost cost={m.cost} />}
                {m.chips && m.chips.length > 0 && i === convo.messages.length - 1 && !streaming && (
                  <div className="ask-chips" role="group" aria-label="Next steps">
                    {m.chips.map((c, j) => (
                      <button key={j} type="button" className="ask-chip" title={c.prompt} onClick={() => onPickStarter(c.prompt)}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                )}
                {/* Web-informed answers skip the Atlas faithfulness check: web
                    facts are outside the corpus and would flag as unfound. */}
                {canVerify && !m.verify && !m.error && !streaming && !m.webSources?.length && (
                  <div className="ask-msg-actions">
                    <button
                      type="button"
                      className="btn btn--quiet btn--sm"
                      onClick={() => onVerify(i)}
                      disabled={verifyingIndex !== null}
                    >
                      {verifyingIndex === i ? 'Checking against the records...' : 'Check this answer'}
                    </button>
                  </div>
                )}
                {m.datasets && m.datasets.length > 0 && (
                  <AskDatasetCard slugs={m.datasets} datasets={datasets} />
                )}
                {unverified > 0 && (
                  <p style={{ marginTop: 6, fontSize: 11.5, color: 'var(--heat-4-text)' }}>
                    {unverified} reference{unverified === 1 ? '' : 's'} could not be verified and {unverified === 1 ? 'is' : 'are'} flagged above.
                  </p>
                )}
                {i === convo.messages.length - 1 && (m.error || m.stopped) && !streaming && (
                  <div className="ask-msg-actions">
                    <button type="button" className="btn btn--quiet btn--sm" onClick={onRegenerate}>
                      {m.error ? 'Retry' : 'Regenerate'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {frPlanning && (
            <p className="fr-pending"><span className="spinner" aria-hidden="true" /> Drafting a research plan…</p>
          )}

          {streaming && (
            <div>
              {draftLane && <span className="ask-lane" data-lane={draftLane}>{LANE_LABEL[draftLane]}</span>}
              {draftActivity ? (
                <AskActivity activity={draftActivity} live answering={!!liveDraft.trim()} opener={openerFor(draftMap)} />
              ) : draftSteps.length > 0 && (
                <div className="ask-steps ask-steps--live">
                  <ol>
                    {draftSteps.map((s, j) => <li key={j}>{s}</li>)}
                  </ol>
                </div>
              )}
              <div className="ask-msg--assistant">
                {renderAnswer(liveDraft, validIds, draftMap, onCite ? {
                  onCite: (c: ParsedCode) => {
                    if (MAP_KINDS.has(c.kind)) {
                      const raw = draftMap[c.id];
                      if (raw) onCite(KIND_TO_PEEK[c.kind], toPeekId(c.kind, raw));
                      return;
                    }
                    onCite(KIND_TO_PEEK[c.kind], c.id);
                  },
                } : {}).nodes}
                {liveDraft.trim() && <span className="ask-caret" aria-hidden="true" />}
              </div>
            </div>
          )}

          {showGenerate && (
            <div className="ask-msg-actions">
              <button type="button" className="btn btn--quiet btn--sm" onClick={onGenerate}>
                Generate answer
              </button>
            </div>
          )}
          {showRegenerate && (
            <div className="ask-msg-actions">
              <button type="button" className="btn btn--quiet btn--sm" onClick={onRegenerate}>
                Regenerate
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
