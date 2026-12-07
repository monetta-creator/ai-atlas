'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  choicesFor, DEPTH, estimateIssue, fmtUsd, FOCUS_THEMES, MODEL_PRESETS, TASKS,
  type Depth, type Rates, type SavantSteer, type SavantTask, type Visual,
} from '@/lib/savant/control';
import type { WeekCost } from '@/lib/data/savant-control';
import { saveSavantControlAction } from '@/lib/actions/savant-control';
import { Badge, Button, Callout, Chip, Field, Input, Segmented, Select, Switch, Textarea } from '@/components/ui';
import ChipInput from './ChipInput';
import { HistoryBars, ProjectionBar } from './CostBars';
import { TASK_COLOR } from './task-colors';

// The Savant control panel's editable half (2026-12-06): which model does
// each weekly task with its projected cost (live as picks, depth and budget
// change), and the steering controls. Steering is advisory: Savant reads it
// and still chooses its own investigation. One Save writes both halves.

export interface ControlInitial {
  models: Record<SavantTask, string>;
  steer: SavantSteer;
  budgetUsd: number;
  editorName: string;
}

const price = (n: number) => (n < 1 ? `$${n.toFixed(n < 0.1 ? 3 : 2)}` : `$${n.toFixed(n % 1 ? 2 : 0)}`);
const sameModels = (a: Record<string, string>, b: Record<string, string>) => TASKS.every((t) => a[t.key] === b[t.key]);

const SKEPTICISM = [
  { value: '0', label: 'Light', what: 'Notes the obvious objections.' },
  { value: '1', label: 'Fair', what: 'Gives the counter-case a paragraph.' },
  { value: '2', label: 'Hard', what: 'Argues the strongest alternative in full.' },
  { value: '3', label: 'Adversarial', what: 'Tries to break every judgment before it stands.' },
];
const VISUAL: { value: Visual; label: string; what: string }[] = [
  { value: 'light', label: 'Light', what: 'A few exhibits, where they earn their place.' },
  { value: 'rich', label: 'Rich', what: 'An exhibit for most findings.' },
  { value: 'max', label: 'Visual first', what: 'Exhibits carry the story; prose connects them.' },
];
const WEIGHTS = [
  { value: '-2', label: '−2' }, { value: '-1', label: '−1' }, { value: '0', label: '0' }, { value: '1', label: '+1' }, { value: '2', label: '+2' },
];
// One-click starting points for the target hint; each stays editable and is
// only a nudge (Savant weighs it on Monday and may choose otherwise).
const NUDGES = [
  'Follow the money: who pays whom for AI, and where the margins land.',
  'Who is quietly winning: a company whose numbers moved before the story did.',
  'What the filings say that the press missed.',
  'The contrarian read: where the consensus on AI in finance may be wrong.',
  'A vendor everyone uses and nobody has examined.',
];

function toneWord(t: number): string {
  if (t < 20) return 'Analytic brief';
  if (t < 45) return 'Mostly analytic';
  if (t < 60) return 'Balanced';
  if (t < 80) return 'Mostly narrative';
  return 'Narrative long-form';
}

export default function ControlPanel({ initial, rates, averages, history }: {
  initial: ControlInitial;
  rates: Rates;
  averages: Partial<Record<SavantTask, number>>;
  history: WeekCost[];
}) {
  const router = useRouter();
  const [models, setModels] = useState(initial.models);
  const [steer, setSteerState] = useState(initial.steer);
  const [budget, setBudget] = useState(String(initial.budgetUsd));
  const [editorName, setEditorName] = useState(initial.editorName);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const budgetNum = Number(budget);
  const budgetOk = Number.isFinite(budgetNum) && budgetNum >= 1 && budgetNum <= 100;
  const est = useMemo(() => estimateIssue(models, { depth: steer.depth }, rates, budgetOk ? budgetNum : initial.budgetUsd), [models, steer.depth, rates, budgetOk, budgetNum, initial.budgetUsd]);
  const dirty =
    !sameModels(models, initial.models) || JSON.stringify(steer) !== JSON.stringify(initial.steer) ||
    budget !== String(initial.budgetUsd) || editorName !== initial.editorName;

  const setSteer = <K extends keyof SavantSteer>(k: K, v: SavantSteer[K]) => { setSteerState((s) => ({ ...s, [k]: v })); setResult(null); };
  const weightOf = (key: string) => steer.focus.find((f) => f.key === key)?.weight ?? 0;
  const setWeight = (key: string, w: number) =>
    setSteer('focus', [...steer.focus.filter((f) => f.key !== key), ...(w ? [{ key, weight: w }] : [])]);
  const researchAt = (d: Depth) => estimateIssue(models, { depth: d }, rates, 100).tasks.find((t) => t.task === 'research')?.usd ?? 0;

  const save = () => {
    setResult(null);
    start(async () => {
      try {
        const r = await saveSavantControlAction({ models, steer, budgetUsd: budgetNum, editorName });
        if (r.ok) { setResult({ ok: true, text: 'Saved. The next run reads these settings.' }); router.refresh(); }
        else setResult({ ok: false, text: r.error });
      } catch (e) {
        setResult({ ok: false, text: e instanceof Error ? e.message : 'The save failed.' });
      }
    });
  };
  const discard = () => {
    setModels(initial.models); setSteerState(initial.steer); setBudget(String(initial.budgetUsd)); setEditorName(initial.editorName); setResult(null);
  };

  const activePreset = MODEL_PRESETS.find((p) => sameModels(p.models, models))?.key ?? null;

  return (
    <>
      {/* ---------------------------------------------------------- models and cost */}
      <section className="svc-section" aria-labelledby="svc-models">
        <div className="svc-section__head">
          <h2 id="svc-models" className="svc-h2">Models and cost</h2>
          <p className="svc-lede">The cheapest capable model does the legwork; the expensive ones go where they buy the most: choosing the investigation, writing it, and the standards edit.</p>
        </div>

        <div className="svc-totals">
          <div className="svc-total">
            <span className="svc-total__figure num">{fmtUsd(est.perIssue)}</span>
            <span className="svc-total__label">Projected per issue</span>
          </div>
          <div className="svc-total">
            <span className="svc-total__figure num">{fmtUsd(est.perMonth)}</span>
            <span className="svc-total__label">Per month</span>
          </div>
          <div className="svc-total">
            <label className="svc-total__budget">
              <span className="svc-total__dollar" aria-hidden="true">$</span>
              <input
                className="svc-total__input num" inputMode="decimal" value={budget} aria-label="Weekly budget in dollars"
                onChange={(e) => { setBudget(e.target.value.replace(/[^\d.]/g, '').slice(0, 6)); setResult(null); }}
              />
            </label>
            <span className="svc-total__label">Weekly budget{!budgetOk && <span className="svc-bad"> (1 to 100)</span>}</span>
          </div>
          <div className="svc-presets" role="group" aria-label="Model presets">
            {MODEL_PRESETS.map((p) => (
              <Chip key={p.key} pressed={activePreset === p.key} title={p.what} onClick={() => { setModels(p.models); setResult(null); }}>{p.label}</Chip>
            ))}
          </div>
        </div>

        {est.overBudget && (
          <Callout label="Over budget" icon="warning">
            <p className="svc-callout-text">This mix projects {fmtUsd(est.perIssue)} an issue against a {fmtUsd(budgetNum)} weekly cap. The run still goes ahead; once the week&apos;s spend reaches the cap, the remaining tasks fall back to plain renderings and the issue&apos;s diagnostics say so.</p>
          </Callout>
        )}
        {est.missingRates.length > 0 && (
          <p className="svc-muted">No rate card for {est.missingRates.join(', ')}; those tasks count as $0 in the projection.</p>
        )}

        <ProjectionBar parts={est.tasks.map((t) => ({ task: t.task, usd: t.usd }))} total={est.perIssue} />

        <div className="svc-tasks">
          {TASKS.map((t) => {
            const pick = models[t.key];
            const rate = rates[pick];
            const e = est.tasks.find((x) => x.task === t.key);
            const avg = averages[t.key];
            return (
              <div key={t.key} className="svc-task">
                <div className="svc-task__main">
                  <div className="svc-task__head">
                    <i className="svc-dot" style={{ background: TASK_COLOR[t.key] }} aria-hidden="true" />
                    <span className="svc-task__name">{t.label}</span>
                    <Badge tone={t.leverage === 'high' ? 'accent' : 'neutral'}>{t.leverage === 'high' ? 'High leverage' : 'Routine'}</Badge>
                  </div>
                  <p className="svc-task__what">{t.what}</p>
                </div>
                <div className="svc-task__pick">
                  <Select aria-label={`Model for ${t.label}`} value={pick} onChange={(ev) => { setModels((m) => ({ ...m, [t.key]: ev.target.value })); setResult(null); }}>
                    {choicesFor(t.key).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </Select>
                  <span className="svc-task__rate">{rate ? `${price(rate.input)} in · ${price(rate.output)} out per M tokens` : 'No rate card'}</span>
                </div>
                <div className="svc-task__cost">
                  <span className="svc-task__usd num">{e ? fmtUsd(e.usd) : '–'}</span>
                  <span className="svc-task__sub">projected</span>
                </div>
                <div className="svc-task__cost">
                  <span className="svc-task__usd svc-task__usd--dim num">{avg !== undefined ? fmtUsd(avg) : '–'}</span>
                  <span className="svc-task__sub">recent average</span>
                </div>
              </div>
            );
          })}
        </div>

        <details className="svc-more">
          <summary className="disclosure">What the last issues actually cost</summary>
          <p className="svc-muted">Issues before Dec 11 ran the old pipeline: its lead loop counts as research and its sections as briefs; its figures leg shows as other.</p>
          <HistoryBars history={history} />
        </details>
      </section>

      {/* ---------------------------------------------------------- steering */}
      <section className="svc-section" aria-labelledby="svc-steer">
        <div className="svc-section__head">
          <h2 id="svc-steer" className="svc-h2">Steering</h2>
          <p className="svc-lede">These are nudges, not orders: Savant reads every one of them and still chooses its own investigation.</p>
        </div>

        <div className="svc-grid">
          <div className="svc-card">
            <h3 className="svc-h3">What to look at</h3>
            <Field label="Watchlist" hint="Companies, products, people or topics to keep an eye on." htmlFor="svc-watch">
              <ChipInput id="svc-watch" values={steer.watchlist} onChange={(v) => setSteer('watchlist', v)} placeholder="Add a company, product or topic" />
            </Field>
            <Field label="Questions for Savant" hint="Savant may take one up as its investigation.">
              <div className="svc-questions">
                {steer.questions.map((qv, i) => (
                  <div key={i} className="svc-question">
                    <Input
                      aria-label={`Question ${i + 1}`} value={qv} maxLength={300}
                      onChange={(e) => setSteer('questions', steer.questions.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                    <Button variant="quiet" size="sm" aria-label={`Remove question ${i + 1}`} onClick={() => setSteer('questions', steer.questions.filter((_, j) => j !== i))}>Remove</Button>
                  </div>
                ))}
                {steer.questions.length < 12 && (
                  <Button size="sm" icon="plus" onClick={() => setSteer('questions', [...steer.questions, ''])}>Add Question</Button>
                )}
              </div>
            </Field>
            <Field label="Next investigation" hint="A one-shot nudge: Savant weighs it on Monday, then clears it." htmlFor="svc-hint">
              <Textarea
                id="svc-hint" rows={2} maxLength={300} value={steer.targetHint ?? ''} placeholder="A company, a filing, a question worth a week"
                onChange={(e) => setSteer('targetHint', e.target.value ? e.target.value : null)}
              />
              <div className="svc-nudges" role="group" aria-label="Starting points">
                {NUDGES.map((n) => (
                  <button key={n} type="button" className="svc-nudge" onClick={() => setSteer('targetHint', n)}>{n.split(':')[0]}</button>
                ))}
              </div>
            </Field>
            <Field label="Leave alone this cycle" hint="Topics or companies Savant should skip." htmlFor="svc-avoid">
              <ChipInput id="svc-avoid" values={steer.avoid} onChange={(v) => setSteer('avoid', v)} placeholder="Add a topic or company" />
            </Field>
          </div>

          <div className="svc-card">
            <h3 className="svc-h3">Focus</h3>
            <p className="svc-muted">Less ← → more of each theme. Zero leaves it to Savant.</p>
            <ul className="svc-focus">
              {FOCUS_THEMES.map((t) => (
                <li key={t.key}>
                  <span className="svc-focus__label">{t.label}</span>
                  <Segmented
                    size="sm" label={`Weight for ${t.label}`} items={WEIGHTS}
                    value={String(weightOf(t.key))} onChange={(v) => setWeight(t.key, Number(v))}
                  />
                </li>
              ))}
            </ul>
          </div>

          <div className="svc-card">
            <h3 className="svc-h3">How deep and how hard</h3>
            <Field label="Research depth">
              <Segmented
                label="Research depth"
                items={(Object.keys(DEPTH) as Depth[]).map((d) => ({ value: d, label: DEPTH[d].label }))}
                value={steer.depth} onChange={(v) => setSteer('depth', v)}
              />
              <p className="svc-hint">{DEPTH[steer.depth].what} Research at this depth: about <b className="num">{fmtUsd(researchAt(steer.depth))}</b> an issue.</p>
              <div className="svc-depthcost">
                {(Object.keys(DEPTH) as Depth[]).map((d) => (
                  <span key={d} data-on={d === steer.depth ? '' : undefined}>{DEPTH[d].label} <b className="num">{fmtUsd(researchAt(d))}</b></span>
                ))}
              </div>
            </Field>
            <Field label="Skepticism">
              <Segmented label="Skepticism" items={SKEPTICISM.map((s) => ({ value: s.value, label: s.label }))} value={String(steer.skepticism)} onChange={(v) => setSteer('skepticism', Number(v))} />
              <p className="svc-hint">{SKEPTICISM[steer.skepticism]?.what}</p>
            </Field>
            <div className="svc-row2">
              <Field label="Prefer primary documents">
                <div className="svc-switchrow">
                  <Switch label="Prefer primary documents" checked={steer.preferPrimary} onChange={(v) => setSteer('preferPrimary', v)} />
                  <span className="svc-hint">Filings, orders and transcripts before reporting.</span>
                </div>
              </Field>
            </div>
            <Field label="Look here first" hint="Domains Savant searches and reads first." htmlFor="svc-favor">
              <ChipInput id="svc-favor" values={steer.favorDomains} onChange={(v) => setSteer('favorDomains', v)} placeholder="sec.gov" transform={(s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')} />
            </Field>
            <Field label="Never use" hint="Domains Savant will not cite." htmlFor="svc-block">
              <ChipInput id="svc-block" values={steer.blockDomains} onChange={(v) => setSteer('blockDomains', v)} placeholder="example.com" transform={(s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')} />
            </Field>
          </div>

          <div className="svc-card">
            <h3 className="svc-h3">The story</h3>
            <Field label="Length" htmlFor="svc-length">
              <input id="svc-length" type="range" className="svc-range" min={1800} max={4500} step={100} value={steer.lengthWords} onChange={(e) => setSteer('lengthWords', Number(e.target.value))} />
              <p className="svc-hint"><b className="num">{steer.lengthWords.toLocaleString('en-US')}</b> words, about {Math.round(steer.lengthWords / 230)} minutes to read.</p>
            </Field>
            <Field label="Tone" htmlFor="svc-tone">
              <input id="svc-tone" type="range" className="svc-range" min={0} max={100} step={5} value={steer.tone} onChange={(e) => setSteer('tone', Number(e.target.value))} />
              <div className="svc-ends"><span>Analytic brief</span><b>{toneWord(steer.tone)}</b><span>Narrative long-form</span></div>
            </Field>
            <Field label="Exhibits">
              <Segmented label="Exhibit appetite" items={VISUAL.map((v) => ({ value: v.value, label: v.label }))} value={steer.visual} onChange={(v) => setSteer('visual', v)} />
              <p className="svc-hint">{VISUAL.find((v) => v.value === steer.visual)?.what}</p>
            </Field>
            <Field label="Hypothesis horizon" htmlFor="svc-horizon">
              <input id="svc-horizon" type="range" className="svc-range" min={4} max={12} step={1} value={steer.horizonWeeks} onChange={(e) => setSteer('horizonWeeks', Number(e.target.value))} />
              <p className="svc-hint">A new hypothesis must be settled or retired within <b className="num">{steer.horizonWeeks}</b> weeks.</p>
            </Field>
            <Field label="Audience" hint="Who is reading and what they need." htmlFor="svc-audience">
              <Textarea id="svc-audience" rows={3} maxLength={500} value={steer.audienceNote} onChange={(e) => setSteer('audienceNote', e.target.value)} />
            </Field>
            <Field label="Editor's name" hint="Signs the standards note printed in each issue." htmlFor="svc-editor">
              <Input id="svc-editor" maxLength={60} value={editorName} onChange={(e) => { setEditorName(e.target.value); setResult(null); }} />
            </Field>
          </div>
        </div>
      </section>

      {(dirty || pending || result) && (
        <div className="svc-savebar" role="region" aria-label="Unsaved changes">
          <span className={result ? (result.ok ? 'svc-good' : 'svc-bad') : 'svc-muted'} aria-live="polite">
            {result ? result.text : pending ? 'Saving…' : 'Unsaved changes to models or steering.'}
          </span>
          <div className="svc-savebar__actions">
            {dirty && <Button variant="quiet" onClick={discard} disabled={pending}>Discard Changes</Button>}
            {dirty && <Button variant="primary" onClick={save} loading={pending} disabled={pending || !budgetOk}>Save Changes</Button>}
            {!dirty && result && <Button variant="quiet" onClick={() => setResult(null)}>Dismiss</Button>}
          </div>
        </div>
      )}
    </>
  );
}
