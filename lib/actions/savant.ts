'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from './shared';

// The Savant desk's run button. The prefs live in the control panel
// (lib/actions/savant-control.ts) since Savant 2 (2026-12-06).

// Run (or resume, or rebuild) a week's issue from the desk. The run parks
// each finished leg in the notebook and returns `partial` when the call's
// wall-clock budget is short, so a second click resumes; the page declares
// maxDuration 800 to match the cron routes.
// One click of the desk's run button: up to 740s of the issue run, moving the
// ui_jobs row the button created (jobId) or the week's open job. Returns a
// one-line outcome; the panel's steps come from the job row it polls.
export async function runSavantIssueAction(weekEnd: string, force: boolean, jobId?: string | null): Promise<{ ok: true; message: string; parked: string | null; href: string | null }> {
  await requireAdmin();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekEnd)) throw new Error('week must be YYYY-MM-DD');
  if (jobId && !/^[0-9a-f-]{36}$/i.test(jobId)) throw new Error('Invalid job id.');
  const { runSavantIssueJob } = await import('../savant/issue-job');
  const { weekEndFor } = await import('../savant/week');
  const week = weekEndFor(weekEnd);
  const result = await runSavantIssueJob(week, { deadlineMs: 740_000, force, origin: process.env.APP_BASE_URL, jobId, actor: 'admin' });
  revalidatePath('/savant/desk');
  revalidatePath('/savant');
  revalidatePath('/savant/archive');
  if ('skipped' in result) return { ok: true, message: `Skipped: ${result.skipped}`, parked: null, href: `/savant/${week}` };
  if ('dry' in result) return { ok: true, message: `Dry run written: "${result.title}".`, parked: null, href: null };
  if ('partial' in result) {
    return { ok: true, message: `Paused after ${result.done.join(', ') || 'the pack'}; the next run resumes at ${result.next}.`, parked: `Paused before ${result.next}. Run again (or let the next cron window) resume it.`, href: null };
  }
  return { ok: true, message: `Published issue No. ${result.issueNumber}: "${result.title}".`, parked: null, href: `/savant/${week}` };
}
