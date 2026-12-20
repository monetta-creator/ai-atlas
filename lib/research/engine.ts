import { pullPage } from './pull';
import { hydratePaper, analyzePaper } from './analysis';
import { checkResearchBudget } from './budget';
import { scoreBacklog } from './preprint/score';
import { buildPreprintIssue, refreshTopicNotes } from './preprint/run';
import { refreshQuestions } from './preprint/questions';
import { latestPreprintMail } from './preprint/email';
import { saveTodaysFrontier } from './frontier/snapshot';
import { refreshFrontier } from '../mutations/frontier';
import { pullShouldWait, pullSince } from './window.ts';
import { getResearchRun, getNextAnalysisCandidates } from '../data/research';
import {
  createDayResearchRun, claimResearchRun, renewResearchLease, releaseResearchLease,
  appendResearchRunNotes, updateResearchRun, pruneRejectedPapers, failStaleResearchRuns,
} from '../mutations/research';
import { lastGoodPullDay, setPullOk } from '../mutations/preprint';
import { sendNewsletterIssue } from '../newsletters/send';
import { originFrom } from '../newsletters/core';
import { embedLater } from '../embed/hooks';
import type { ResearchEngineRun, ResearchProgress } from '../types';

// The research library's checkpointed daily engine, shared by the cron route
// and Run Now on /research/settings. Every unit persists before the next
// begins, so an invocation that runs out of time resumes where it stopped:
//   pull     one arXiv page per unit over the run's submission-date window
//            (window.ts), offset = the run's scanned_count
//   triage   score every waiting paper for the reader (preprint/score.ts)
//   brief    pick, write and publish the day's Preprint, then email it
//   analyze  full findings for the issue's papers and the next best scored
//   topics   refresh the topic notes and open questions that are a week old
// The brief comes before the findings so it is out early in the morning.
// 'agent' and 'review' rows predate 2026-12-18 and fall through to analyze.

const PULL_DAY_CAP = 20_000;       // entries scanned: a three-week catch-up
const PULL_FAILURE_CAP = 2;        // each failure already waited out 3 retries
const SCORE_POOL = 6;
const ANALYZE_CAP = 25;            // findings per day
const ANALYZE_POOL = 3;
const ANALYZE_FAILURE_CAP = 5;
const ARXIV_POLITENESS_MS = 3200;

export function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

// Create (or resume) today's day-keyed run. since_date reaches back over every
// weekday whose pull did not finish.
export async function getOrCreateTodayResearchRun(): Promise<{ runId: string; day: string }> {
  // Stale-run janitor: fail any prior day's run still marked running before
  // touching today's row (it can never be resumed once its day has passed).
  await failStaleResearchRuns().catch(() => {});
  const day = todayUTC();
  const { id, created } = await createDayResearchRun(day, pullSince(day, await lastGoodPullDay(day)));
  if (created) await pruneRejectedPapers().catch(() => {});
  return { runId: id, day };
}

export { claimResearchRun };

function progressOf(run: ResearchEngineRun, notes: string[], analyzed: number): ResearchProgress {
  return {
    runId: run.id, day: run.day, step: run.step, done: run.status === 'completed',
    counters: {
      scanned: run.scanned_count, pulled: run.pulled_count, kept: run.kept_count, rejected: run.rejected_count, analyzed,
    },
    notes,
  };
}

// Mail the day's issue to everyone subscribed. Safe to call on every later
// window: a person already mailed is skipped, a failed address is retried.
export async function deliverPreprint(day: string, deadlineAt: number): Promise<string | null> {
  const mail = await latestPreprintMail(originFrom(process.env), day);
  if (!mail) return null;
  const r = await sendNewsletterIssue('preprint', mail, { deadlineAt });
  if (!r.configured) return 'email: not set up, nothing sent';
  return r.sent || r.failed ? `email: ${r.sent} sent${r.failed ? `, ${r.failed} failed` : ''}` : null;
}

const errText = (e: unknown) => String((e as Error)?.message ?? 'error').slice(0, 160);

// One invocation's worth of work: loop bounded units until the deadline or
// the run completes. The caller holds the lease (claimResearchRun) first.
export async function advanceResearchRun(runId: string, deadlineAt: number): Promise<ResearchProgress> {
  const notes: string[] = [];
  let pullFailures = 0;
  let briefTries = 0;
  let analyzed = 0;
  let analyzeFailures = 0;
  const analyzeFailedIds: string[] = [];
  const step = (s: 'triage' | 'brief' | 'analyze' | 'topics') => updateResearchRun(runId, { step: s });
  const keepLease = () => { void renewResearchLease(runId).catch(() => {}); };

  try {
    while (Date.now() < deadlineAt) {
      const run = await getResearchRun(runId);
      if (!run) throw new Error('research run not found');
      if (run.status === 'completed') return progressOf(run, notes, analyzed);
      await renewResearchLease(runId);

      // ---- pull ----
      if (run.step === 'pull') {
        if (run.scanned_count >= PULL_DAY_CAP) {
          notes.push(`pull: ${run.scanned_count} scanned, ${run.pulled_count} new (day cap reached)`);
          await step('triage');
          continue;
        }
        try {
          const r = await pullPage(runId, run.scanned_count, run.since_date, run.day);
          pullFailures = 0;
          if (r.done) {
            await setPullOk(runId, true);
            notes.push(`pull: ${run.scanned_count + r.scanned} scanned since ${run.since_date}, ${run.pulled_count + r.inserted} new`);
            await step('triage');
            continue;
          }
          await new Promise((resolve) => setTimeout(resolve, ARXIV_POLITENESS_MS));
        } catch (e) {
          pullFailures++;
          notes.push(`pull failed at offset ${run.scanned_count}: ${errText(e)}`);
          if (pullFailures >= PULL_FAILURE_CAP) {
            if (pullShouldWait(new Date().getUTCHours())) {
              notes.push('pull: waiting for the next window');
              return progressOf(run, notes, analyzed);
            }
            notes.push('pull: going ahead without the rest, the next run covers the gap');
            await step('triage');
          }
        }
        continue;
      }

      // ---- triage: score everything waiting ----
      if (run.step === 'triage') {
        const budget = await checkResearchBudget();
        if (!budget.ok) {
          notes.push(`score: daily budget reached ($${budget.spentUsd.toFixed(2)}), scoring stopped`);
        } else {
          const r = await scoreBacklog({ deadlineAt, pool: SCORE_POOL, runId, onRound: keepLease });
          for (const e of r.errors.slice(0, 3)) notes.push(`score chunk failed: ${e}`);
          if (r.left > 0 && Date.now() >= deadlineAt) break;
          const now = await getResearchRun(runId);
          notes.push(`score: ${r.scored} scored, ${now?.kept_count ?? 0} worth listing${r.left ? `, ${r.left} left for later` : ''}`);
        }
        await step('brief');
        continue;
      }

      // ---- brief: today's issue, then its email ----
      if (run.step === 'brief') {
        briefTries++;
        const beat = setInterval(keepLease, 60_000); // writing outlasts one lease
        try {
          const r = await buildPreprintIssue(run.day, { deadlineAt });
          notes.push(...r.notes);
          if (r.published || r.alreadyPublished) {
            // The map's numbers for the day's papers, then the day's snapshot:
            // the email quotes both. Neither may hold the email back.
            await refreshFrontier({ deadlineAt, max: 200 }).catch((e) => notes.push(`frontier failed: ${errText(e)}`));
            await saveTodaysFrontier(run.day).catch((e) => notes.push(`frontier snapshot failed: ${errText(e)}`));
            const mailed = await deliverPreprint(run.day, deadlineAt).catch((e) => `email failed: ${errText(e)}`);
            if (mailed) notes.push(mailed);
          } else if (Date.now() >= deadlineAt) {
            break;
          }
        } catch (e) {
          notes.push(`brief failed: ${errText(e)}`);
          if (briefTries < 2) continue;
          // Leave the step where it is so a later window gets a clean attempt,
          // unless this is already the afternoon.
          if (pullShouldWait(new Date().getUTCHours())) return progressOf(run, notes, analyzed);
        } finally {
          clearInterval(beat);
        }
        await step('analyze');
        continue;
      }

      // ---- topics: weekly notes, then done ----
      if (run.step === 'topics') {
        const r = await refreshTopicNotes({ deadlineAt });
        notes.push(...r.notes);
        if (r.updated) notes.push(`topics: ${r.updated} note${r.updated === 1 ? '' : 's'} rewritten`);
        const open = await refreshQuestions({ deadlineAt }).catch((e) => ({ live: 0, notes: [`questions failed: ${errText(e)}`] }));
        notes.push(...open.notes);
        // By now the day's findings are embedded: place the papers that were
        // waiting for one (no model call), and rank the whole map again.
        const map = await refreshFrontier({ deadlineAt, max: 600 }).catch((e) => { notes.push(`frontier failed: ${errText(e)}`); return null; });
        if (map) notes.push(`frontier: ${map.placed} placed, ${map.frontier} ringed of ${map.points}${map.left ? ', more waiting' : ''}`);
        await updateResearchRun(runId, { step: 'complete', status: 'completed' });
        continue;
      }

      // ---- analyze: ANALYZE_POOL papers at a time, budget-guarded ----
      const budget = await checkResearchBudget();
      const candidates = budget.ok && analyzeFailures < ANALYZE_FAILURE_CAP
        ? await getNextAnalysisCandidates(run.day, analyzeFailedIds, ANALYZE_POOL, ANALYZE_CAP)
        : [];
      if (!candidates.length) {
        notes.push(`findings: ${analyzed} written${analyzeFailures ? `, ${analyzeFailures} failed` : ''}${budget.ok ? '' : ', daily budget reached'}`);
        await step('topics');
        continue;
      }
      const results = await Promise.allSettled(candidates.map((c) => hydratePaper(c.id).then(() => analyzePaper(c.id))));
      const ok: string[] = [];
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') {
          analyzed++;
          ok.push(candidates[i].id);
          return;
        }
        analyzeFailures++;
        analyzeFailedIds.push(candidates[i].id);
        notes.push(`finding failed (paper ${candidates[i].id}): ${errText(r.reason)}`);
      });
      if (ok.length) embedLater('paper', ok);
    }
    const run = await getResearchRun(runId);
    if (!run) throw new Error('research run not found');
    if (run.status !== 'completed') notes.push('time budget reached: resume to continue');
    return progressOf(run, notes, analyzed);
  } finally {
    // Persist issue notes for the settings page, including the time-budget
    // line: it is the only DB evidence a window was exhausted.
    await appendResearchRunNotes(runId, notes).catch(() => {});
    await releaseResearchLease(runId).catch(() => {});
  }
}
