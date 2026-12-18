import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { enforceCitations } from '../citations';
import { saveGeneratedReport, deleteGeneratedReport } from '../mutations/reports';
import { appendNotebook, consumeSteer, insertHypothesis, updateHypothesis, clearHypothesisUpdatesForWeek } from '../mutations/savant';
import { getNotebook, getSavantPrefs, getSelfCompany } from '../data/savant';
import { getSavantIssue } from '../data/savant-issues';
import { buildSavantPack } from './pack';
import { md2html } from './write';
import { allowlistForSavant } from './allowlist';
import { checkSavantBudget } from './budget';
import { addWeeks, makeMondayPlan, hypothesisExistsForWeek } from './plan';
import { sendSavantIssue, sendSavantNewsletter } from './email';
import { isCurrentIssue } from '../newsletters/core';
import { researchLeg } from './research';
import { writeStory } from './story';
import { resolveSeries, trackedForCharts } from './series';
import { standardsReview, reviseStory, stripSignature } from './standards';
import { writeBriefs } from './briefs';
import { readHypotheses } from './readings';
import { DEPTH } from './control';
import { emptyDossier, type CorpusEntry, type Dossier } from './dossier-core';
import { dropSentencesNaming, scrubNames, storyChecks, storyMarkdown, type StoryContext } from './story-core';
import { CITE_RE, citationOrder, type IssueBrief, type LegDiagnostic, type SavantStory } from './story-types';
import type { SavantNarrative, SavantPack, PlanPayload, HypothesisReading, EditorReview, SavedSavantIssue, SavantPrefs } from './types';

// Savant 2's Friday run (2026-12-06). One investigation a week, in legs that
// park their results so a cron call that runs short resumes where it
// stopped (kind 'query', key 'leg:<name>' in the notebook; a dry run parks
// to a file instead and saves nothing):
//   plan (if the week has none, or only a pre-Savant-2 plan)
//   pack (the week's data half, rebuilt every call; no reader organization)
//   research1..N (lib/savant/research.ts: Atlas tools + web search + web
//     fetch on the research model, into a graded evidence file; N by depth)
//   write (lib/savant/story.ts on the write model: judgments, story, exhibits)
//   editor (lib/savant/standards.ts on the editor model) and one revision
//   briefs ("Also this week"), readings (the ledger, horizons enforced)
//   save (published), the ledger, the email.
// The story is stored structured (narrative.story, rendered by
// components/savant/story) and flattened into narrative.lead.html for the
// PDF and the email. Past the budget or on a leg failure the run falls back
// to a plainer issue and records why in narrative.diagnostics, never silence.

type Leg = 'research1' | 'research2' | 'research3' | 'research4' | 'write' | 'editor' | 'revise' | 'briefs' | 'readings';

interface ParkStore {
  get<T>(leg: string): Promise<T | null>;
  put<T>(leg: string, value: T): Promise<void>;
}

function notebookStore(weekEnd: string): ParkStore {
  return {
    async get<T>(leg: string) {
      const rows = await getNotebook(weekEnd, ['query']);
      const row = rows.find((r) => r.key === `leg:${leg}`);
      return row ? ((row.payload as { value: T }).value ?? null) : null;
    },
    async put<T>(leg: string, value: T) {
      await appendNotebook(weekEnd, weekEnd, [{ kind: 'query', key: `leg:${leg}`, payload: { leg, value } }]);
    },
  };
}

const PREVIEW_DIR = () => join(process.cwd(), 'private', 'savant', 'preview');

function fileStore(weekEnd: string): ParkStore {
  const path = join(PREVIEW_DIR(), `${weekEnd}.legs.json`);
  const load = async (): Promise<Record<string, unknown>> => { try { return JSON.parse(await readFile(path, 'utf8')); } catch { return {}; } };
  return {
    async get<T>(leg: string) { const all = await load(); return (all[leg] as T) ?? null; },
    async put<T>(leg: string, value: T) { const all = await load(); all[leg] = value; await mkdir(PREVIEW_DIR(), { recursive: true }); await writeFile(path, JSON.stringify(all)); },
  };
}

export interface IssueRunOpts {
  deadlineMs?: number;        // wall-clock budget for THIS call; the run parks and returns `partial` when short
  email?: boolean;            // send the Friday email after save (default: prefs.email_enabled)
  force?: boolean;            // delete an existing issue for the week and rebuild
  origin?: string;            // for absolute links in the email
  onLeg?: (leg: string, state: 'running' | 'done') => Promise<void> | void; // progress for the run registry (lib/savant/issue-job.ts)
  dry?: boolean;              // local preview: park legs to private/savant/preview, write <week>.json, save nothing
  replan?: boolean;           // dry only: plan the week again with the current steering (not persisted)
}

export type IssueRunResult =
  | { id: string; weekEnd: string; issueNumber: number; title: string; sent?: string[]; failed?: { email: string; error: string }[]; replaced?: boolean }
  | { partial: true; weekEnd: string; done: string[]; next: string }
  | { dry: true; weekEnd: string; path: string; title: string; diagnostics: LegDiagnostic[] }
  | { skipped: string };

interface ResearchParked { dossier: Dossier; corpus: CorpusEntry[]; dropped: string[]; error?: string; ms: number; model: string }
interface WriteParked { story: SavantStory | null; dropped: string[]; error?: string; ms: number }
interface ReviseParked { story: SavantStory; applied: number; rejected: string[]; removed: string[] }

const ms = (t: number) => Date.now() - t;

// The issue a run publishes when research or writing failed: the plan, what
// the desk set out to do, and the evidence it did gather, all sourced.
export function fallbackStory(plan: PlanPayload | null, dossier: Dossier, why: string): SavantStory {
  const lines = dossier.evidence.slice(0, 8).map((e) => `${e.text} [^${e.source}]`);
  const blocks: SavantStory['blocks'] = [
    { type: 'p', md: `The desk set out this week to answer one question: ${dossier.question || plan?.why || 'what moved in the AI economy'}. ${why}` },
    ...(lines.length ? [{ type: 'h' as const, id: 'what-we-found', text: 'What the research did find' }, ...lines.map((md) => ({ type: 'p' as const, md }))] : []),
  ];
  const used = new Set(lines.flatMap((l) => [...l.matchAll(CITE_RE)].map((m) => m[1])));
  const sources = dossier.sources.filter((s) => used.has(s.id));
  const story: SavantStory = {
    version: 2, kicker: 'Desk note', title: plan?.target ?? plan?.topic ?? 'This week', dek: 'The investigation did not complete this week. What the desk gathered is below.',
    question: dossier.question, readMinutes: 2, judgments: [], blocks, exhibits: [], counter: '', changeView: plan?.hypothesis.what_would_settle_it ?? [],
    method: `The research leg gathered ${dossier.sources.length} sources before it stopped.`, sources,
  };
  const order = citationOrder(story);
  story.sources.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
  return story;
}

// One judgment for the PDF's bottom line and the email: the likelihood and
// confidence, the judgment, then its basis with numbered source links.
function judgmentMd(story: SavantStory, j: SavantStory['judgments'][number]): string {
  const order = citationOrder(story);
  const url = new Map(story.sources.map((s) => [s.id, s.url]));
  const basis = j.basis.replace(CITE_RE, (_m, id: string) => (url.get(id) && order.get(id) ? ` [${order.get(id)}](${url.get(id)})` : ''));
  return `**${j.likelihood[0].toUpperCase()}${j.likelihood.slice(1)}, ${j.confidence} confidence.** ${j.text} ${basis}`.trim();
}

function briefsMd(briefs: IssueBrief[]): string {
  return briefs.map((b) => `**${b.title}.** ${b.md}`).join('\n\n');
}

async function readerOrgNames(): Promise<string[]> {
  const self = await getSelfCompany().catch(() => null);
  return self?.name ? [self.name] : [];
}

async function ensurePlan(weekEnd: string, prefs: SavantPrefs, store: ParkStore, opts: IssueRunOpts, avoidNames: string[]): Promise<PlanPayload> {
  const budget = await checkSavantBudget(weekEnd);
  const stored = (await getNotebook(weekEnd, ['plan']))[0]?.payload as PlanPayload | undefined;
  if (opts.dry) {
    const parked = await store.get<PlanPayload>('plan');
    if (parked) return parked;
    const plan = stored?.target && !opts.replan ? stored : await makeMondayPlan({ day: weekEnd, weekEnd, prefs, budgetOk: budget.ok, avoidNames });
    await store.put('plan', plan);
    return plan;
  }
  if (stored?.target) return stored;
  // No plan, or a plan from before Savant 2 (no target): plan now, on Friday's
  // material. The week's hypothesis, if one was posed, stands.
  const plan = await makeMondayPlan({ day: weekEnd, weekEnd, prefs, budgetOk: budget.ok, avoidNames });
  await appendNotebook(weekEnd, weekEnd, [{ kind: 'plan', key: 'plan', payload: plan }]);
  if (!(await hypothesisExistsForWeek(weekEnd))) {
    await insertHypothesis({
      statement: plan.hypothesis.statement, question_slug: plan.question_slug, posed_week: weekEnd,
      what_would_settle: plan.hypothesis.what_would_settle_it, watch: plan.hypothesis.watch,
      horizon_week: addWeeks(weekEnd, plan.horizon_weeks ?? prefs.steer.horizonWeeks),
    });
  }
  if (!plan.fallback) await consumeSteer({ clearTargetHint: Boolean(prefs.steer.targetHint), removeQuestion: plan.took_question ?? null });
  return plan;
}

export async function runSavantIssue(weekEnd: string, opts: IssueRunOpts = {}): Promise<IssueRunResult> {
  const t0 = Date.now();
  const deadline = t0 + (opts.deadlineMs ?? 270_000);
  const timeLeft = () => deadline - Date.now();
  const prefs = await getSavantPrefs();
  if (!prefs.enabled && !opts.dry) return { skipped: 'savant disabled' };
  const store = opts.dry ? fileStore(weekEnd) : notebookStore(weekEnd);
  const { models, steer } = prefs;

  let replaced = false;
  if (!opts.dry) {
    const existing = await getSavantIssue(weekEnd);
    if (existing) {
      if (!opts.force) return { skipped: `issue exists for week ending ${weekEnd}` };
      await deleteGeneratedReport(existing.id);
      await clearHypothesisUpdatesForWeek(weekEnd);
      replaced = true;
    }
  }

  const orgNames = await readerOrgNames();
  const plan = await ensurePlan(weekEnd, prefs, store, opts, orgNames);
  await opts.onLeg?.('pack', 'running');
  const built = await buildSavantPack(weekEnd, { v2: true });
  // The week's notebook as stored with the issue: no diary sentence and no
  // connection, echo, anomaly or miss naming the reader organization.
  const namesOrg = (x: unknown) => orgNames.some((n) => n.length >= 3 && JSON.stringify(x).toLowerCase().includes(n.toLowerCase()));
  const nb = built.notebook;
  const pack: SavantPack = {
    ...built, plan,
    notebook: {
      notes: nb.notes.map((n) => ({ ...n, text: dropSentencesNaming(n.text, orgNames) })).filter((n) => n.text),
      connections: nb.connections.filter((x) => !namesOrg(x)),
      echoes: nb.echoes.filter((x) => !namesOrg(x)),
      anomalies: nb.anomalies.filter((x) => !namesOrg(x)),
      misses: nb.misses.filter((x) => !namesOrg(x)),
    },
  };
  await opts.onLeg?.('pack', 'done');
  const budget = await checkSavantBudget(weekEnd);
  const avoid = [...steer.avoid, ...orgNames];
  const done: string[] = [];
  const diagnostics: LegDiagnostic[] = [];
  const legDone = async (leg: string) => { done.push(leg); await opts.onLeg?.(leg, 'done'); };
  const partial = (next: string): IssueRunResult => ({ partial: true, weekEnd, done, next });
  const codeHrefs = new Map(pack.mapHrefs.map((m) => [m.code, m.href]));

  // 1. Research passes.
  const depth = DEPTH[steer.depth] ?? DEPTH.standard;
  let dossier: Dossier | null = null;
  let corpus: CorpusEntry[] = [];
  // One extra pass when the planned passes end with fewer than three sources
  // (a pass that fails outright should not cost the week its story).
  for (let i = 1; i <= depth.legs + 1; i++) {
    const thin = !dossier || dossier.sources.length < 3;
    if (i > depth.legs && !thin) break;
    const leg = `research${i}` as Leg;
    let r = await store.get<ResearchParked>(leg);
    if (!r) {
      if (!budget.ok) { diagnostics.push({ leg, status: 'skipped', note: 'weekly budget spent' }); break; }
      if (i > 1 && dossier && !dossier.openLeads.length && !thin) break;
      if (timeLeft() < 240_000) return partial(leg);
      await opts.onLeg?.('research', 'running');
      const t = Date.now();
      try {
        const res = await researchLeg({
          plan, prior: dossier, priorCorpus: corpus, steer, model: models.research, weekEnd, leg: i,
          deadlineAt: Math.min(Date.now() + 330_000, deadline - 30_000), avoidNames: avoid, codeHrefs,
        });
        r = { dossier: res.dossier, corpus: res.corpus, dropped: res.dropped, error: res.error, ms: ms(t), model: models.research };
      } catch (e) {
        r = { dossier: dossier ?? { ...emptyDossier(plan.target ?? plan.topic, plan.key_question ?? plan.why) }, corpus, dropped: [], error: (e as Error).message.slice(0, 300), ms: ms(t), model: models.research };
      }
      await store.put(leg, r);
    }
    dossier = r.dossier; corpus = r.corpus;
    diagnostics.push({ leg, status: r.error ? (r.dossier.sources.length ? 'fallback' : 'error') : 'ok', model: r.model, ms: r.ms, note: r.error ?? `${r.dossier.sources.length} sources, ${r.dossier.evidence.length} pieces of evidence${r.dropped.length ? `, ${r.dropped.length} unfound refs dropped` : ''}` });
  }
  dossier = dossier ?? emptyDossier(plan.target ?? plan.topic, plan.key_question ?? plan.why);
  await legDone('research');

  // 2. The story.
  const positions = pack.mapHrefs.filter((m) => m.href.startsWith('/claim/') || m.href.startsWith('/bridge/'));
  let w = await store.get<WriteParked>('write');
  if (!w) {
    const t = Date.now();
    if (!budget.ok || dossier.sources.length < 3) {
      w = { story: null, dropped: [], error: !budget.ok ? 'weekly budget spent' : `only ${dossier.sources.length} sources found`, ms: 0 };
    } else {
      // A story with thinking takes several minutes; start it only with room to finish.
      if (timeLeft() < 450_000) return partial('write');
      await opts.onLeg?.('write', 'running');
      try {
        const companies = await trackedForCharts(avoid);
        const res = await writeStory({ plan, dossier, steer: { ...steer, avoid }, model: models.write, weekEnd, positions, companies, timeoutMs: Math.min(timeLeft() - 40_000, 660_000) });
        const series = await resolveSeries(res.story, avoid);
        w = { story: series.story, dropped: [...res.dropped, ...series.dropped], ms: ms(t) };
      } catch (e) {
        w = { story: null, dropped: [], error: (e as Error).message.slice(0, 300), ms: ms(t) };
      }
    }
    await store.put('write', w);
  }
  const fellBack = !w.story;
  let story: SavantStory = w.story ?? fallbackStory(plan, dossier, w.error === 'weekly budget spent'
    ? 'The week\'s research budget was spent before the investigation could be written.'
    : 'The investigation could not be completed this week; the desk will return to it.');
  diagnostics.push({ leg: 'write', status: fellBack ? (w.error ? 'error' : 'fallback') : 'ok', model: models.write, ms: w.ms, note: w.error ?? `${story.blocks.length} blocks, ${story.exhibits.length} exhibits${w.dropped.length ? `, ${w.dropped.length} dropped by validation` : ''}` });
  await legDone('write');

  const ctx: StoryContext = { dossier, allowHrefs: new Set(positions.map((p) => p.href)), visual: steer.visual };

  // 3. Standards editor and one revision.
  let review = await store.get<EditorReview>('editor');
  if (!review) {
    const checks = storyChecks(story, { avoidNames: avoid, lengthWords: steer.lengthWords });
    const t = Date.now();
    if (fellBack || !budget.ok) {
      review = { name: prefs.editor_name, verdict: 'publish', requiredEdits: [], cuts: [], note: fellBack ? 'This week\'s issue is a short desk note: the investigation did not complete, and the editor did not review it.' : 'This issue published on the automated checks alone: the week\'s budget was spent before the editor read it.', checks };
      diagnostics.push({ leg: 'editor', status: 'skipped', note: fellBack ? 'no story to review' : 'budget spent' });
    } else {
      if (timeLeft() < 150_000) return partial('editor');
      await opts.onLeg?.('editor', 'running');
      try {
        review = await standardsReview({ story, dossier, checks, model: models.editor, editorName: prefs.editor_name, weekEnd });
        diagnostics.push({ leg: 'editor', status: 'ok', model: models.editor, ms: ms(t), note: `${review.verdict}, ${review.requiredEdits.length} edits, ${review.cuts.length} cuts` });
      } catch (e) {
        review = { name: prefs.editor_name, verdict: 'publish', requiredEdits: [], cuts: [], note: 'The editor could not review this issue; it publishes on the automated checks alone.', checks };
        diagnostics.push({ leg: 'editor', status: 'error', model: models.editor, ms: ms(t), note: (e as Error).message.slice(0, 300) });
      }
    }
    await store.put('editor', review);
  } else diagnostics.push({ leg: 'editor', status: 'ok', model: models.editor, note: `${review.verdict} (parked)` });
  await legDone('editor');

  let rv = await store.get<ReviseParked>('revise');
  if (!rv) {
    let next = story; let applied = 0; const rejected: string[] = [];
    if ((review.requiredEdits.length || review.cuts.length) && budget.ok && !fellBack) {
      if (timeLeft() < 120_000) return partial('revise');
      await opts.onLeg?.('revise', 'running');
      try {
        const r = await reviseStory({ story, review, ctx, model: models.write, weekEnd });
        next = r.story; applied = r.applied; rejected.push(...r.rejected);
      } catch (e) {
        rejected.push(`revision failed: ${(e as Error).message.slice(0, 200)}`);
      }
    }
    const scrubbed = scrubNames(next, avoid);
    rv = { story: scrubbed.story, applied, rejected, removed: scrubbed.removed };
    await store.put('revise', rv);
  }
  story = rv.story;
  diagnostics.push({ leg: 'revise', status: rv.rejected.some((r) => r.startsWith('revision failed')) ? 'error' : 'ok', model: models.write, note: `${rv.applied} applied, ${rv.rejected.length} rejected${rv.removed.length ? `, ${rv.removed.length} sentences naming an uncovered company removed` : ''}` });
  await legDone('revise');

  // 4. Also this week.
  const allow = allowlistForSavant(pack, { story });
  let briefs = await store.get<IssueBrief[]>('briefs');
  if (!briefs) {
    const t = Date.now();
    if (!budget.ok) briefs = [];
    else {
      if (timeLeft() < 60_000) return partial('briefs');
      await opts.onLeg?.('briefs', 'running');
      try {
        briefs = await writeBriefs(pack, { model: models.briefs, allow: allow.hrefs, avoid, exclude: `${story.title}. ${plan.target ?? plan.topic}. ${story.question}`, excludeUrls: new Set(story.sources.map((s) => s.url)) });
        diagnostics.push({ leg: 'briefs', status: 'ok', model: models.briefs, ms: ms(t), note: `${briefs.length} briefs` });
      } catch (e) {
        briefs = [];
        diagnostics.push({ leg: 'briefs', status: 'error', model: models.briefs, ms: ms(t), note: (e as Error).message.slice(0, 300) });
      }
    }
    await store.put('briefs', briefs);
  }
  await legDone('briefs');

  // 5. The ledger's readings.
  let readings = await store.get<HypothesisReading[]>('readings');
  if (!readings) {
    if (timeLeft() < 60_000) return partial('readings');
    await opts.onLeg?.('readings', 'running');
    const t = Date.now();
    readings = await readHypotheses({ pack, dossier, open: pack.hypotheses.open, model: models.readings, horizonWeeks: steer.horizonWeeks, allow: allow.hrefs, retireNames: orgNames, budgetOk: budget.ok });
    diagnostics.push({ leg: 'readings', status: 'ok', model: models.readings, ms: ms(t), note: `${readings.length} read, ${readings.filter((r) => r.moved).length} moved, ${readings.filter((r) => r.direction === 'closed' || r.direction === 'retired').length} resolved` });
    await store.put('readings', readings);
  }
  await legDone('readings');

  // 6. Assemble, gate, save.
  const dropped: string[] = [];
  const gate = (html: string): string => {
    const g = enforceCitations(html, allow);
    dropped.push(...g.dropped);
    return g.html ?? '';
  };
  // The PDF prints the judgments as its bottom line (summary), so the
  // flattened story starts at the dek.
  const leadHtml = gate(md2html(storyMarkdown(story, { judgments: false })));
  // A hypothesis posed this week around the reader organization (a plan
  // written before Savant 2) is not presented; the ledger retires it.
  const hitsOrg = (t: string) => orgNames.some((n) => n.length >= 3 && t.toLowerCase().includes(n.toLowerCase()));
  const freshRaw = pack.hypotheses.fresh;
  const fresh = freshRaw && !hitsOrg(freshRaw.statement) ? freshRaw : null;
  if (freshRaw && !fresh && !readings.some((r) => r.id === freshRaw.id)) {
    const note = 'Retired: Savant no longer frames its work around a single reader organization.';
    readings = [...readings, { id: freshRaw.id, statement: freshRaw.statement, posedWeek: freshRaw.posed_week, direction: 'retired', note, html: '', verdict: null, horizon: null, moved: false }];
  }
  // Hypotheses retired for naming the reader organization leave the ledger
  // without being printed: the issue never names it.
  const orgRetired = readings.filter((r) => r.direction === 'retired' && hitsOrg(r.statement));
  const shownReadings = readings.filter((r) => !orgRetired.includes(r));
  if (orgRetired.length) diagnostics.push({ leg: 'ledger', status: 'ok', note: `${orgRetired.length} hypotheses framed around the reader organization retired without being printed` });
  const freshHorizon = fresh ? (fresh.horizon_week ?? addWeeks(weekEnd, plan.horizon_weeks ?? steer.horizonWeeks)) : null;
  // The stored pack keeps no ledger copy (the narrative's readings are the
  // record, and older statements can name the reader organization).
  pack.hypotheses = { fresh, open: [] };

  const narrative: SavantNarrative = {
    title: story.title,
    summary: story.judgments.map((j) => gate(md2html(judgmentMd(story, j)))),
    lead: { title: story.title, html: leadHtml, wordCount: leadHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length },
    hypotheses: {
      fresh: fresh ? { statement: fresh.statement, html: gate(md2html(`${fresh.statement}\n\nWhat would settle it: ${fresh.what_would_settle.join('; ')}. Savant will close or retire it by ${freshHorizon}.`)) } : null,
      readings: shownReadings.map((r) => ({ ...r, html: gate(md2html(r.note)) })).sort((a, b) => Number(Boolean(b.moved)) - Number(Boolean(a.moved))),
    },
    departments: briefs.length ? [{ key: 'moved', title: 'Also this week', html: gate(md2html(briefsMd(briefs))), empty: false }] : [],
    editor: { ...review, note: stripSignature(review.note, review.name) },
    research: {
      queries: dossier.queries.map((x) => ({ tool: x.tool, query: x.query, results: 0, round: x.round })),
      roundsUsed: dossier.stats.rounds,
      webSearches: dossier.stats.webSearches,
      dropped: [...w.dropped, ...rv.rejected.map((r) => `revision: ${r}`), ...rv.removed.map((r) => `removed: ${r}`)],
    },
    citedTags: [],
    dropped: [...new Set(dropped)],
    models: { writer: models.write, editor: models.editor, lead: models.research },
    revised: rv.applied > 0,
    figures: [],
    version: 2,
    story,
    briefs,
    diagnostics,
  };

  if (opts.dry) {
    const saved: SavedSavantIssue = { id: `preview-${weekEnd}`, week_end: weekEnd, pack, narrative, is_published: false, generated_at: pack.generatedAt };
    await mkdir(PREVIEW_DIR(), { recursive: true });
    const path = join(PREVIEW_DIR(), `${weekEnd}.json`);
    await writeFile(path, JSON.stringify(saved, null, 1));
    return { dry: true, weekEnd, path, title: narrative.title, diagnostics };
  }

  let id: string;
  try {
    id = await saveGeneratedReport({
      kind: 'savant', subject: null, title: narrative.title,
      scope_from: pack.windowFrom.slice(0, 10), scope_to: weekEnd, pack, narrative, generated_at: pack.generatedAt, isPublished: true,
    });
  } catch (e) {
    if ((e as { code?: string } | null)?.code === '23505') return { skipped: `issue exists for week ending ${weekEnd}` };
    throw e;
  }

  // The ledger: this week's reading of every open hypothesis.
  for (const r of [...narrative.hypotheses.readings, ...orgRetired]) {
    const hrefs = [...r.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).slice(0, 6);
    const status = r.direction === 'closed' ? 'closed' : r.direction === 'retired' ? 'retired' : 'open';
    const direction = r.direction === 'strengthened' || r.direction === 'weakened' ? r.direction : 'unchanged';
    await updateHypothesis(r.id, { week: weekEnd, direction, note: r.note, hrefs, moved: Boolean(r.moved) }, status, r.verdict, r.horizon ?? null);
  }

  const saved: SavedSavantIssue = { id, week_end: weekEnd, pack, narrative, is_published: true, generated_at: pack.generatedAt };
  // People subscribed on /newsletters get this week's issue; the older list
  // below still follows prefs.email_enabled.
  if (opts.email !== false && isCurrentIssue(weekEnd, new Date())) {
    await sendSavantNewsletter(saved, opts.origin ?? process.env.APP_BASE_URL ?? '', deadline + 40_000)
      .catch((e) => console.error(`[savant] newsletter: ${e instanceof Error ? e.message : 'email error'}`));
  }
  const wantEmail = opts.email ?? prefs.email_enabled;
  let sent: string[] | undefined; let failed: { email: string; error: string }[] | undefined;
  if (wantEmail) {
    const r = await sendSavantIssue(saved, opts.origin ?? process.env.APP_BASE_URL ?? '').catch((e) => ({ sent: [], failed: [{ email: '*', error: e instanceof Error ? e.message : 'email error' }] }));
    sent = r.sent; failed = r.failed;
  }
  return { id, weekEnd, issueNumber: pack.issueNumber, title: narrative.title, sent, failed, ...(replaced ? { replaced: true } : {}) };
}
