import type { NextRequest } from 'next/server';
import { cronGate, pingDeadman } from '@/lib/cron/shared';
import { runSavantIssueJob } from '@/lib/savant/issue-job';
import { weekEndFor } from '@/lib/savant/week';
import { sendSavantNewsletter } from '@/lib/savant/email';
import { getSavantIssue } from '@/lib/data/savant-issues';

// Savant's Friday issue: 20:00 UTC (vercel.json), with sweeps at 20:20 and
// 20:40 that call the same runner (app/api/cron/savant/issue/sweep*/route.ts):
// the run parks each finished leg in the notebook and a later call resumes,
// so a call that runs short (an 800s cap, 740s of work) resumes in the next window.
// ?week=YYYY-MM-DD (a Friday) backfills; ?force=1 rebuilds an existing issue.
// Same gate as every cron route: Bearer CRON_SECRET, failing closed when unset.
export const dynamic = 'force-dynamic';
export const maxDuration = 800;

export async function handleIssueCron(req: NextRequest): Promise<Response> {
  const denied = cronGate(req);
  if (denied) return denied;
  const raw = req.nextUrl.searchParams.get('week');
  const weekEnd = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? weekEndFor(raw) : weekEndFor(new Date().toISOString().slice(0, 10));
  const force = req.nextUrl.searchParams.get('force') === '1';
  try {
    // Registered as a run (actor cron): the rail shows the Friday issue while it
    // writes, and a sweep window resumes the same row a parked call left.
    const result = await runSavantIssueJob(weekEnd, { deadlineMs: 740_000, force, origin: req.nextUrl.origin || process.env.APP_BASE_URL, actor: 'cron' });
    if ('id' in result) pingDeadman(process.env.HC_PING_URL_SAVANT_ISSUE);
    // A sweep that finds the issue already published mails anyone the first
    // window did not reach (one per person, newsletter_sends). Never a backfill.
    if (!raw && 'skipped' in result) {
      const issue = await getSavantIssue(weekEnd);
      if (issue?.is_published) {
        await sendSavantNewsletter(issue, process.env.APP_BASE_URL || req.nextUrl.origin, Date.now() + 120_000)
          .catch((e) => console.error(`[savant] newsletter sweep: ${e instanceof Error ? e.message : 'email error'}`));
      }
    }
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'savant issue error' });
  }
}

export async function GET(req: NextRequest): Promise<Response> {
  return handleIssueCron(req);
}
