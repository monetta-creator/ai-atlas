// Which submission dates a run's arXiv pull must cover. PURE, no imports:
// scripts/test-preprint.mjs loads it in plain Node.
//
// arXiv shows a paper in its API only after the announcement: submissions up
// to 14:00 ET are announced that evening at 20:00 ET, Sunday to Thursday.
// Papers sent in from Friday afternoon through Monday afternoon therefore
// first appear Monday night, AFTER Monday's 10:00 UTC run. The old window (one
// day back, three on Monday) never reached them, so no weekend paper was ever
// pulled, and a day lost to an arXiv outage stayed lost.

const DAY_MS = 86_400_000;
export const MAX_LOOKBACK_DAYS = 21;

const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toISO = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function shiftDay(iso: string, delta: number): string {
  return toISO(toMs(iso) + delta * DAY_MS);
}

// The earliest submission date first visible to a run on this day. Monday sees
// what was announced Sunday night (from Thursday afternoon on); Tuesday sees
// Monday night's batch (from Friday afternoon on); the rest reach back two.
export function windowStart(day: string): string {
  const dow = new Date(toMs(day)).getUTCDay();
  return shiftDay(day, dow === 1 || dow === 2 ? -4 : -2);
}

function nextWeekday(day: string): string {
  let d = shiftDay(day, 1);
  while ([0, 6].includes(new Date(toMs(d)).getUTCDay())) d = shiftDay(d, 1);
  return d;
}

// The window for today's run given the last day whose pull finished: today's
// own window, stretched back over every weekday since then that did not pull.
export function pullSince(day: string, lastGoodDay: string | null): string {
  const own = windowStart(day);
  const floor = shiftDay(day, -MAX_LOOKBACK_DAYS);
  if (!lastGoodDay || lastGoodDay >= day) return lastGoodDay ? own : floor;
  const firstMissed = nextWeekday(lastGoodDay);
  const start = firstMissed < day ? windowStart(firstMissed) : own;
  const since = start < own ? start : own;
  return since < floor ? floor : since;
}

// A pull that keeps failing waits for the next cron window (10:00, 11:50,
// 13:40, 15:40 UTC) until early afternoon; after that the run goes ahead with
// what it has, and tomorrow's window covers the gap.
export function pullShouldWait(hourUTC: number): boolean {
  return hourUTC < 13;
}
