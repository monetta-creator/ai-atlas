import type { NextRequest } from 'next/server';
import { cronGate, pingDeadman } from '@/lib/cron/shared';
import { getOrCreateTodayResearchRun, claimResearchRun, advanceResearchRun, deliverPreprint } from '@/lib/research/engine';
import { getResearchRun, getResearchPrefs } from '@/lib/data/research';
import { failResearchRun } from '@/lib/mutations/research';

// The research engine's cron driver: one run per UTC weekday through the
// checkpointed engine (pull, score, brief, findings, topics). Same gate as every cron
// route: Bearer CRON_SECRET, failing closed when unset; allow-listed in
// proxy.ts via the shared /api/cron/* prefix. The /sweep sibling is the
// second daily invocation that resumes whatever this one's budget could not
// finish.
export const dynamic = 'force-dynamic';
export const maxDuration = 800;

const WORK_BUDGET_MS = 700_000;

export async function GET(req: NextRequest): Promise<Response> {
  const denied = cronGate(req);
  if (denied) return denied;

  if (!(await getResearchPrefs()).enabled) {
    return Response.json({ done: true, skipped: 'research paused (the switch on /research/settings turns it back on)' });
  }
  const deadlineAt = Date.now() + WORK_BUDGET_MS;
  const { runId, day } = await getOrCreateTodayResearchRun();
  const existing = await getResearchRun(runId);
  // Dead-man ping: fired on every invocation that ends with the run
  // COMPLETED (fresh or alreadyComplete), never on busy/error/paused.
  if (existing?.status === 'completed') {
    pingDeadman(process.env.HC_PING_URL_RESEARCH);
    // A later window retries any address the morning send could not reach.
    const email = await deliverPreprint(day, deadlineAt).catch(() => null);
    return Response.json({ day, done: true, alreadyComplete: true, email });
  }
  if (!(await claimResearchRun(runId))) return Response.json({ day, done: false, busy: true });
  try {
    const progress = await advanceResearchRun(runId, deadlineAt);
    if (progress.done) pingDeadman(process.env.HC_PING_URL_RESEARCH);
    return Response.json(progress);
  } catch (e) {
    const msg = String((e as Error)?.message ?? 'research error');
    await failResearchRun(runId, msg).catch(() => {});
    return Response.json({ day, done: false, error: msg });
  }
}
