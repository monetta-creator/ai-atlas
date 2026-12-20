// The Frontier map from the command line. Needs .env.local.
//
//   npx -y tsx scripts/frontier.mts points [max]    place waiting papers (novelty, earlier work), then rank
//   npx -y tsx scripts/frontier.mts rank            only re-rank
//   npx -y tsx scripts/frontier.mts days            rebuild the daily snapshots for past issue days
//   npx -y tsx scripts/frontier.mts day YYYY-MM-DD  write one day's snapshot as the engine would
//   npx -y tsx scripts/frontier.mts status
//
// No model call and no email anywhere here.

import path from 'node:path';
import { config } from 'dotenv';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
config({ path: path.join(REPO, '.env.local'), quiet: true });
process.env.DB_POOL_MAX ??= '6';

const m = await import('../lib/mutations/frontier');
const { q } = await import('../lib/db');
const cmd = process.argv[2];

if (cmd === 'points') {
  const max = Number(process.argv[3] ?? 20000);
  const started = Date.now();
  // Several batches at once: each is one transaction of vector lookups.
  let placed = 0;
  for (;;) {
    const ids = await m.getPapersNeedingNovelty(120);
    if (!ids.length || placed >= max) break;
    const chunks = [0, 1, 2, 3, 4, 5].map((i) => ids.slice(i * 20, i * 20 + 20)).filter((c) => c.length);
    const done = await Promise.all(chunks.map((c) => m.placePapers(c)));
    placed += done.reduce((a, b) => a + b, 0);
    process.stdout.write(`\rplaced ${placed} (${Math.round((Date.now() - started) / 1000)}s)`);
  }
  const r = await m.rankFrontier();
  console.log(`\npoints ${r.points}, at the frontier ${r.frontier}`);
} else if (cmd === 'rank') {
  console.log(await m.rankFrontier());
} else if (cmd === 'days') {
  const { rebuildFrontierDays } = await import('../lib/research/frontier/snapshot');
  console.log(await rebuildFrontierDays());
} else if (cmd === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(process.argv[3] ?? '')) {
  const { saveTodaysFrontier } = await import('../lib/research/frontier/snapshot');
  await saveTodaysFrontier(process.argv[3]);
  console.log(`snapshot written for ${process.argv[3]}`);
} else if (cmd === 'status') {
  console.table(await q(
    `select count(*)::int as points, count(novelty)::int as with_novelty, count(*) filter (where frontier)::int as frontier,
            (select count(*)::int from paper_links) as links, (select count(*)::int from frontier_days) as days,
            (select count(*)::int from research_question_states) as question_states
       from frontier_points`
  ));
} else {
  console.error('usage: npx -y tsx scripts/frontier.mts points [max] | rank | days | day YYYY-MM-DD | status');
  process.exit(1);
}
process.exit(0);
