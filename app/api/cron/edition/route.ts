import type { NextRequest } from 'next/server';
import { cronGate, pingDeadman } from '@/lib/cron/shared';
import { runDailyEdition } from '@/lib/edition/run';
import { sendEditionEmail } from '@/lib/edition/email';

// The daily edition's cron driver: weekdays 16:45 UTC (vercel.json), after
// research's last window. Single-shot like the weekly roundup
// (app/api/cron/roundup/route.ts), idempotent on the day (runDailyEdition
// checks getEditionForDay first). Same gate as every cron route: Bearer
// CRON_SECRET, failing closed when unset; covered by proxy.ts's `/api/cron/`
// prefix allow-list (no route-by-route entry needed).
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest): Promise<Response> {
  const denied = cronGate(req);
  if (denied) return denied;
  const startedAt = Date.now();
  // ?day=YYYY-MM-DD writes (or re-checks) a specific edition: backfills and
  // the maintainer's manual runs. Same idempotency as the daily call.
  const rawDay = req.nextUrl.searchParams.get('day');
  const dayParam = rawDay && /^\d{4}-\d{2}-\d{2}$/.test(rawDay) ? rawDay : undefined;
  try {
    // The scheduled call (no ?day=) may replace an edition built before press
    // time (a manual preview); a backfill for a named day never replaces.
    const result = await runDailyEdition(dayParam, { replaceEarly: !dayParam });
    // Dead-man ping: only when the run actually finished, never on error.
    pingDeadman(process.env.HC_PING_URL_EDITION);
    // The scheduled run mails today's edition, whether it built it just now or
    // found it already built; newsletter_sends keeps it to one per person. A
    // backfill for a named day never mails, and a mail problem never turns a
    // published edition into an error.
    let email: unknown;
    if (!dayParam) {
      email = await sendEditionEmail(new Date().toISOString().slice(0, 10), startedAt + (maxDuration - 15) * 1000)
        .catch((e) => ({ error: e instanceof Error ? e.message : 'email error' }));
    }
    return Response.json({ ...result, ...(email ? { email } : {}) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'edition error' });
  }
}
