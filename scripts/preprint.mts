// Preprint from the terminal. Reads .env.local.
//
//   npx -y tsx scripts/preprint.mts try 2612.28759 2612.28031   write items, save nothing
//   npx -y tsx scripts/preprint.mts pull 2026-10-15 2026-12-18  load a window of arXiv papers (idempotent)
//   npx -y tsx scripts/preprint.mts score [minutes]             score everything waiting
//   npx -y tsx scripts/preprint.mts rescore 2026-12-01 2026-12-18   score papers triaged before Preprint existed
//   npx -y tsx scripts/preprint.mts issue 2026-12-17            build and publish one day's issue, no email
//   npx -y tsx scripts/preprint.mts picks 2026-12-17            show what the editor would choose, save nothing
//   npx -y tsx scripts/preprint.mts swap 2026-12-17 3 2612.1234 replace item 3 of an issue with another paper
//   npx -y tsx scripts/preprint.mts findings                    write the detail for issue papers that lack it
//   npx -y tsx scripts/preprint.mts compare [DAY]              find the number pairs again
//   npx -y tsx scripts/preprint.mts topics [--force]            rewrite the topic notes
//   npx -y tsx scripts/preprint.mts questions [--force|--fresh] refresh the open questions (--fresh starts over)
import { readFileSync } from 'node:fs';

for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

const [cmd, ...args] = process.argv.slice(2);
const { q, one } = await import('../lib/db.ts');
const t0 = new Date();

async function spentSince(since: Date): Promise<number> {
  const row = await one<{ usd: number }>(
    `select coalesce(sum(cost_usd), 0)::float as usd from ai_cost_log where feature like 'preprint%' and created_at >= $1`,
    [since]
  );
  return row?.usd ?? 0;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DAY = /^\d{4}-\d\d-\d\d$/;

if (cmd === 'try') {
  const { writeItem } = await import('../lib/research/preprint/write.ts');
  const { wordCount, ITEM_FIELDS } = await import('../lib/research/preprint/core.ts');
  for (const id of args) {
    const [p] = await q<Parameters<typeof writeItem>[0]>(
      `select id::text as id, arxiv_id, url, title, abstract, comments, brief_topic from papers where arxiv_id = $1`,
      [id]
    );
    if (!p) {
      console.log(id, 'not in the library');
      continue;
    }
    try {
      const w = await writeItem(p);
      console.log(`\n${id}  ${p.title}`);
      for (const f of ITEM_FIELDS) console.log(`  ${f.padEnd(9)} ${w[f]}  [${wordCount(w[f])}]`);
      console.log(`  topics    ${w.topics.join(', ')}`);
      console.log(`  links     ${w.links.map((l) => `${l.label} ${l.url}`).join('  ')}`);
    } catch (e) {
      console.log(`\n${id}  FAILED: ${(e as Error).message}`);
    }
  }
} else if (cmd === 'pull') {
  const { fetchArxivWindow } = await import('../lib/research/arxiv.ts');
  const { upsertArxivPapers, createResearchRun, updateResearchRun, bumpResearchPullCounts } = await import('../lib/mutations/research.ts');
  const { shiftDay } = await import('../lib/research/window.ts');
  const [from, to] = args;
  if (!DAY.test(from ?? '') || !DAY.test(to ?? '')) throw new Error('usage: pull FROM TO');
  const runId = await createResearchRun(from);
  let scanned = 0;
  let added = 0;
  // Three days at a time: arXiv slows down and then errors on deep offsets.
  for (let a = from; a <= to; a = shiftDay(a, 3)) {
    const b = shiftDay(a, 2) < to ? shiftDay(a, 2) : to;
    let start = 0;
    let total = 1;
    while (start < total) {
      const page = await fetchArxivWindow(a, b, start);
      total = page.totalResults;
      if (!page.entries.length && start < total) {
        await pause(10_000);
        continue;
      }
      const n = page.entries.length ? await upsertArxivPapers(runId, page.entries) : 0;
      await bumpResearchPullCounts(runId, page.entries.length, n);
      scanned += page.entries.length;
      added += n;
      start += page.entries.length;
      await pause(3200);
    }
    console.log(`${a} to ${b}: ${scanned} seen, ${added} new so far`);
  }
  await updateResearchRun(runId, { step: 'complete', status: 'completed' });
} else if (cmd === 'score') {
  const { scoreBacklog } = await import('../lib/research/preprint/score.ts');
  const deadlineAt = Date.now() + Number(args[0] ?? 10) * 60_000;
  const r = await scoreBacklog({ deadlineAt, pool: 10, onRound: (left) => process.stdout.write(`${left} `) });
  console.log(`\n${r.scored} scored, ${r.left} left`, r.errors.slice(0, 5));
} else if (cmd === 'rescore') {
  const { scoreBatch } = await import('../lib/research/preprint/score.ts');
  const [from, to] = args;
  if (!DAY.test(from ?? '') || !DAY.test(to ?? '')) throw new Error('usage: rescore FROM TO');
  const papers = await q<{ id: string; title: string; abstract: string | null }>(
    `select id::text as id, title, abstract from papers
      where brief_score is null and triage_status <> 'pending' and origin = 'arxiv' and published_at between $1::date and $2::date
      order by published_at desc`,
    [from, to]
  );
  const chunks: (typeof papers)[] = [];
  for (let i = 0; i < papers.length; i += 25) chunks.push(papers.slice(i, i + 25));
  let done = 0;
  let failed = 0;
  const worker = async () => {
    for (let c = chunks.shift(); c; c = chunks.shift()) {
      const r = await scoreBatch(c).catch(() => null);
      if (r) done += r.scored;
      else failed += c.length;
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`${papers.length} to score, ${done} scored, ${failed} failed (run again to retry)`);
} else if (cmd === 'issue') {
  const { buildPreprintIssue } = await import('../lib/research/preprint/run.ts');
  for (const day of args) {
    console.log(day, await buildPreprintIssue(day, { deadlineAt: Date.now() + 600_000, publishedAt: `${day}T11:00:00Z` }));
  }
} else if (cmd === 'picks') {
  const { choosePicks } = await import('../lib/research/preprint/run.ts');
  const { getBriefCandidates, getBriefPapers } = await import('../lib/data/preprint.ts');
  const { CANDIDATE_DAYS, PICK_SCORE } = await import('../lib/research/preprint/core.ts');
  for (const day of args) {
    const ids = await choosePicks(day, await getBriefCandidates(day, CANDIDATE_DAYS, PICK_SCORE));
    console.log(`\n${day}`);
    for (const p of await getBriefPapers(ids)) console.log(`  ${p.arxiv_id}  ${String(p.brief_topic).padEnd(15)} ${p.title.slice(0, 110)}`);
  }
} else if (cmd === 'swap') {
  const { writeItem } = await import('../lib/research/preprint/write.ts');
  const { replacePreprintItem } = await import('../lib/mutations/preprint.ts');
  const [day, position, arxivId] = args;
  const [p] = await q<Parameters<typeof writeItem>[0]>(
    `select id::text as id, arxiv_id, url, title, abstract, comments, brief_topic from papers where arxiv_id = $1`,
    [arxivId ?? '']
  );
  if (!DAY.test(day ?? '') || !p) throw new Error('usage: swap DAY POSITION ARXIV_ID (the paper must be in the library)');
  const w = await writeItem(p);
  console.log(await replacePreprintItem(day, Number(position), p.id, w) ? `${day} #${position}: ${w.headline}` : 'nothing replaced');
} else if (cmd === 'findings') {
  const { hydratePaper, analyzePaper } = await import('../lib/research/analysis.ts');
  const todo = await q<{ id: string }>(
    `select p.id::text as id from preprint_items i join papers p on p.id = i.paper_id where p.extraction is null`
  );
  let done = 0;
  const worker = async () => {
    for (let p = todo.shift(); p; p = todo.shift()) {
      const id = p.id;
      await hydratePaper(id).then(() => analyzePaper(id)).then(() => { done += 1; }, (e) => console.log(id, (e as Error).message));
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log(`${done} findings written`);
} else if (cmd === 'compare') {
  const { q } = await import('../lib/db');
  const { drawCompares } = await import('../lib/research/preprint/run');
  for (const i of await q<{ id: string; day: string }>(`select id::text as id, to_char(day, 'YYYY-MM-DD') as day from preprint_issues where status = 'published' and ($1::date is null or day = $1::date) order by day`, [args[0] ?? null])) {
    console.log(i.day, `${await drawCompares(i.id)} with bars`);
  }
} else if (cmd === 'topics') {
  const { refreshTopicNotes } = await import('../lib/research/preprint/run.ts');
  console.log(await refreshTopicNotes({ deadlineAt: Date.now() + 600_000, force: args.includes('--force') }));
} else if (cmd === 'questions') {
  const { refreshQuestions } = await import('../lib/research/preprint/questions.ts');
  const { listQuestions } = await import('../lib/data/preprint.ts');
  console.log(await refreshQuestions({ deadlineAt: Date.now() + 600_000, force: args.includes('--force') || args.includes('--fresh'), fresh: args.includes('--fresh') }));
  for (const x of await listQuestions()) {
    console.log(`\n${x.question}\n  ${x.summary}`);
    for (const p of x.papers) console.log(`  ${p.side === 'a' ? x.side_a : p.side === 'b' ? x.side_b : 'It depends'}: ${p.headline} | ${p.why}`);
  }
} else {
  console.log('usage: try | pull | rescore | score | issue | compare | picks | swap | findings | topics | questions (see the top of this file)');
}

console.log(`model spend: $${(await spentSince(t0)).toFixed(4)}`);
process.exit(0);
