import { q, one } from '../db';
import { routedStructured } from '../model-route';
import { loadStoryItems } from '../edition/pack';
import { clusterStories } from '../edition/cluster';
import { isAiStory } from '../edition/desks';
import { fallbackPlan, validatePlanV2 } from './plan-core';
import { getNotebook, getOpenHypotheses } from '../data/savant';
import { FOCUS_THEMES } from './control';
import type { Hypothesis, PlanPayload, SavantPrefs } from './types';
import { previousWeekEnd } from './week';

// Savant's Monday plan (Savant 2, 2026-12-06): the week's investigation.
// Not a topic but a target (a company, product, deal, regulator action or
// market) with the key question the week's public record can answer, two to
// four competing explanations to test, and the leads the research legs start
// from; plus the week's NEW falsifiable hypothesis with a horizon. Inputs are
// the stores (questions, recent investigations, open hypotheses, last week's
// connections and anomalies, the biggest story clusters since Friday) and
// the control panel's steering: the watchlist, reader questions, focus
// weights, things to avoid, the desk's suggested target, skepticism. The
// steering informs; the desk decides. One call on the plan model (Opus by
// default: the choice of investigation is the highest-leverage call of the
// week); a deterministic plan stands in when it fails or the budget is spent.

const SKEPTICISM = [
  'Take the obvious reading seriously; look for where it is incomplete.',
  'Test the obvious reading against at least one serious alternative.',
  'Assume the public narrative may be wrong; pick the target where the gap between what is claimed and what the record shows looks widest.',
  'Hunt for the gap between claims and evidence: prefer targets where company statements, filings and outside measurements disagree.',
];

const planSystem = (skepticism: number, audience: string) =>
  `You are Savant, the investigations desk of The AI Atlas, an independent publication about the AI economy. ` +
  `Readers: ${audience} ` +
  `Every Monday you choose ONE investigation for the week, the way the best independent investigative ` +
  `research shops do: a specific target (a company, a product, a deal, a regulator's action, a market or a ` +
  `claim everyone repeats) and the key question the public record can actually answer by Friday: filings, ` +
  `earnings calls, regulator documents, court records, official data, job postings, pricing pages, papers. ` +
  `Prefer the target where this week's evidence is thickest, most contradictory or most surprising, and where ` +
  `the answer would change what a reader does. A good key question is specific and checkable ("Is X's claimed ` +
  `AI cost saving visible in its efficiency ratio?"), never a theme ("AI in banking"). Name two to four ` +
  `competing explanations of what is going on, each one a reader could hold, so the research can test them ` +
  `against each other. List the leads to start from: exact documents, searches, data series. ${SKEPTICISM[skepticism] ?? SKEPTICISM[2]} ` +
  `Also pose ONE new falsifiable hypothesis the coming weeks can settle, with what would settle it and what to ` +
  `watch; never re-pose an open one. Work only from what you are given; invent no facts. Public information ` +
  `only. Never use an em dash; use a comma or a colon instead.`;

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    target: { type: 'string', description: 'ONE specific company, product, deal, regulator action, market or claim under investigation, under 12 words' },
    key_question: { type: 'string', description: 'one specific, checkable question the public record can answer this week, one sentence under 35 words' },
    question_slug: { type: 'string', description: 'one of the question slugs given' },
    why: { type: 'string', description: 'two sentences: why this investigation this week' },
    explanations: { type: 'array', items: { type: 'string' }, description: 'two to four competing explanations to test' },
    leads: { type: 'array', items: { type: 'string' }, description: 'three to eight exact documents, searches or data series to start from' },
    took_question: { type: 'string', description: 'the reader question this takes up, copied exactly, or an empty string' },
    hypothesis: {
      type: 'object',
      additionalProperties: false,
      properties: {
        statement: { type: 'string', description: 'one falsifiable sentence, under 45 words' },
        what_would_settle_it: { type: 'array', items: { type: 'string' }, description: '2 to 3 items' },
        watch: { type: 'array', items: { type: 'string' }, description: 'public series or record types to watch, 2 to 4' },
      },
      required: ['statement', 'what_would_settle_it', 'watch'],
    },
    sources_to_pull: { type: 'array', items: { type: 'string' }, description: 'record kinds or public sources to read this week, up to 6' },
  },
  required: ['target', 'key_question', 'question_slug', 'why', 'explanations', 'leads', 'took_question', 'hypothesis', 'sources_to_pull'],
};

async function recentPlans(weekEnd: string, n = 6): Promise<PlanPayload[]> {
  const rows = await q<{ payload: PlanPayload }>(
    `select payload from savant_notebook
      where kind = 'plan' and week_end < $1::date
      order by week_end desc limit $2`,
    [weekEnd, n]
  );
  return rows.map((r) => r.payload);
}

function fmtHypotheses(hs: Hypothesis[]): string {
  if (!hs.length) return 'none yet';
  return hs.map((h) => `- (posed ${h.posed_week}${h.horizon_week ? `, settle by ${h.horizon_week}` : ''}) ${h.statement}`).join('\n');
}

export function addWeeks(day: string, weeks: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  return d.toISOString().slice(0, 10);
}

export async function makeMondayPlan(input: {
  day: string;
  weekEnd: string;
  prefs: SavantPrefs;
  budgetOk: boolean;
  avoidNames?: string[];      // names Savant does not cover beyond the panel's list (the reader organization)
}): Promise<PlanPayload> {
  const { day, weekEnd, prefs } = input;
  const steer = { ...prefs.steer, avoid: [...prefs.steer.avoid, ...(input.avoidNames ?? [])] };
  const rotation = prefs.lead_rotation.length ? prefs.lead_rotation : ['capability', 'build-out', 'unit-economics', 'mispricing', 'rent', 'geopolitics', 'labor'];

  const [questions, recent, open, lastWeek, { items }] = await Promise.all([
    q<{ slug: string; title: string }>(`select slug, title from questions order by sort_order`),
    recentPlans(weekEnd),
    getOpenHypotheses(),
    getNotebook(previousWeekEnd(weekEnd), ['connection', 'anomaly']),
    loadStoryItems(day),
  ]);
  const avoid = steer.avoid.map((a) => a.toLowerCase());
  const clean = (s: string) => !avoid.some((a) => s.toLowerCase().includes(a));
  const clusters = clusterStories(items).filter((c) => (isAiStory(c.lead) || c.items.some(isAiStory)) && clean(c.lead.headline)).slice(0, 14);
  const top = clusters[0] ? { headline: clusters[0].lead.headline, url: clusters[0].lead.url } : null;
  const fallback = { ...fallbackPlan({ rotation, recent: recent.map((r) => r.question_slug), topCluster: top, weekEnd }), horizon_weeks: steer.horizonWeeks };

  const override = prefs.lead_override?.trim() || null;
  if (override) fallback.topic = override;
  if (!input.budgetOk) return fallback;

  const lastWeekLines = lastWeek.slice(0, 15).map((r) => {
    const p = r.payload as { record?: { title: string }; target?: { code: string; statement: string }; note?: string };
    if (r.kind === 'connection' && p.record && p.target) return `- ${p.record.title} ~ ${p.target.code}: ${p.target.statement}`;
    if (r.kind === 'anomaly' && p.note) return `- ${p.note}`;
    return null;
  }).filter((l): l is string => Boolean(l) && clean(l!));

  const focusLines = steer.focus.map((f) => {
    const label = FOCUS_THEMES.find((t) => t.key === f.key)?.label ?? f.key;
    return `- ${label}: ${f.weight > 0 ? 'more' : 'less'}${Math.abs(f.weight) > 1 ? ', strongly' : ''}`;
  });

  const user = [
    `WEEK ENDING: ${weekEnd} (planning on ${day})`,
    '',
    'QUESTIONS ON THE ARGUMENT MAP (slug: title):',
    ...questions.map((qu) => `- ${qu.slug}: ${qu.title}`),
    '',
    `RECENT INVESTIGATIONS (do not repeat a target within six weeks unless the record changed): ${recent.length ? recent.map((r) => `${r.target ?? r.topic} [${r.question_slug}]`).join('; ') : 'none yet'}.`,
    `ROTATION HINT: ${rotation.join(' > ')}. Next in rotation: ${fallback.question_slug}. Follow the week over the rotation.`,
    override ? `THE DESK ASKS FOR THIS TARGET (use it): ${override}` : '',
    steer.targetHint ? `THE DESK SUGGESTS A TARGET (weigh it; take it if the record supports an investigation): ${steer.targetHint}` : '',
    steer.questions.length ? `READER QUESTIONS (take one up if the week's record can answer it; copy it exactly into took_question):\n${steer.questions.map((x) => `- ${x}`).join('\n')}` : '',
    steer.watchlist.length ? `THE DESK'S WATCHLIST (prefer targets here when the week supports it): ${steer.watchlist.join(', ')}` : '',
    focusLines.length ? `FOCUS WEIGHTS FROM THE DESK:\n${focusLines.join('\n')}` : '',
    steer.avoid.length ? `NEVER INVESTIGATE OR NAME: ${steer.avoid.join(', ')}` : '',
    '',
    'OPEN HYPOTHESES (do not re-pose):',
    fmtHypotheses(open),
    '',
    "LAST WEEK'S CONNECTIONS AND ANOMALIES:",
    lastWeekLines.length ? lastWeekLines.join('\n') : '- none recorded',
    '',
    'BIGGEST STORY CLUSTERS SINCE FRIDAY:',
    ...clusters.map((c) => `- ${c.lead.headline} (${c.outlets.length} outlet${c.outlets.length === 1 ? '' : 's'})`),
  ].filter(Boolean).join('\n');

  try {
    const out = await routedStructured<unknown>({
      model: prefs.models.plan,
      system: planSystem(steer.skepticism, steer.audienceNote),
      user,
      toolName: 'submit_plan',
      toolDescription: "Return the week's investigation: target, key question, competing explanations, leads, and the new hypothesis.",
      schema: PLAN_SCHEMA,
      maxTokens: 2000,
      timeoutMs: 120_000,
      effort: 'medium',
      feature: 'savant_plan',
      metadata: { week_end: weekEnd, day },
    });
    const plan = validatePlanV2(out, { rotation, fallback, avoid: steer.avoid, readerQuestions: steer.questions, horizonWeeks: steer.horizonWeeks });
    if (override) { plan.topic = override; plan.target = override; }
    return plan;
  } catch {
    return fallback;
  }
}

export async function hypothesisExistsForWeek(weekEnd: string): Promise<boolean> {
  const row = await one<{ n: number }>(`select count(*)::int as n from savant_hypotheses where posed_week = $1::date`, [weekEnd]);
  return (row?.n ?? 0) > 0;
}
