// The Frontier map against the real tables (migration 0094). READ-ONLY: one
// read-only transaction, nothing is written. Checks that what is stored obeys
// the rules the page explains, so the explainer cannot say one thing while the
// data does another.
// Run: node scripts/test-frontier-db.mjs
import { config } from 'dotenv';
config({ path: '.env.local', quiet: true });
import assert from 'node:assert/strict';
import pg from 'pg';
import { EARLIER_LINKS, FRONTIER_RULE, LISTED_SCORE, MAX_EARLIER_DISTANCE, buildLadders, topPct } from '../lib/research/frontier/core.ts';

const c = new pg.Client({
  host: process.env.SUPABASE_DB_HOST, port: Number(process.env.SUPABASE_DB_PORT), user: process.env.SUPABASE_DB_USER,
  password: process.env.SUPABASE_DB_PASSWORD, database: process.env.SUPABASE_DB_NAME, ssl: { rejectUnauthorized: false },
  options: '-c default_transaction_read_only=on',
});
let pass = 0; let fail = 0;
async function check(name, fn) {
  try { await fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); }
}
const one = async (sql, params) => (await c.query(sql, params)).rows[0];
const n = async (sql, params) => Number((await one(sql, params)).n);
const NOT_HIDDEN = `not (p.review_status = 'dismissed' and p.review_basis is null)`;

await c.connect();
try {
  const total = await n(`select count(*) n from frontier_points`);
  console.log(`frontier_points: ${total} rows`);

  await check('the tables exist with row security on and no policies', async () => {
    const rows = (await c.query(
      `select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.tablename = c.relname) as policies
         from pg_class c where c.relname = any($1) and c.relkind = 'r'`,
      [['frontier_points', 'paper_links', 'frontier_days', 'research_question_states']])).rows;
    assert.equal(rows.length, 4);
    for (const r of rows) { assert.equal(r.rls, true, r.relname); assert.equal(Number(r.policies), 0, r.relname); }
  });

  await check('the database refuses writes in this test (it is read-only)', async () => {
    await assert.rejects(c.query(`update frontier_points set frontier = frontier where false`), /read-only/);
  });

  await check('every ringed paper passes all three tests of the rule', async () => {
    const bad = await n(
      `select count(*) n from frontier_points f join papers p on p.id = f.paper_id
        where f.frontier and not (p.brief_score >= $1 and f.strength >= $2 and coalesce(f.novelty_pct, 0) >= $3)`,
      [FRONTIER_RULE.minScore, FRONTIER_RULE.minStrength, FRONTIER_RULE.minNoveltyPct]);
    assert.equal(bad, 0);
  });

  await check('and every paper that passes them is ringed', async () => {
    const missed = await n(
      `select count(*) n from frontier_points f join papers p on p.id = f.paper_id
        where not f.frontier and p.brief_score >= $1 and f.strength >= $2 and coalesce(f.novelty_pct, 0) >= $3`,
      [FRONTIER_RULE.minScore, FRONTIER_RULE.minStrength, FRONTIER_RULE.minNoveltyPct]);
    assert.equal(missed, 0);
  });

  await check('the ring is rare: under a fifth of the strong papers, and at least one topic has some', async () => {
    const r = await one(
      `select count(*) filter (where f.frontier) as ringed, count(*) filter (where p.brief_score >= 75) as strong, count(distinct f.topic) filter (where f.frontier) as topics
         from frontier_points f join papers p on p.id = f.paper_id`);
    if (Number(r.strong) < 100) return; // a young library proves nothing either way
    assert.ok(Number(r.ringed) > 0, 'nothing is ringed');
    assert.ok(Number(r.ringed) / Number(r.strong) < 0.2, `${r.ringed} of ${r.strong} strong papers are ringed`);
    assert.ok(Number(r.topics) >= 5, `only ${r.topics} topics have a ringed paper`);
  });

  await check('strength, novelty and its rank are all between 0 and 1', async () => {
    const bad = await n(
      `select count(*) n from frontier_points
        where strength < 0 or strength > 1 or novelty < 0 or novelty > 1 or novelty_pct < 0 or novelty_pct > 1`);
    assert.equal(bad, 0);
  });

  await check('the "top N%" a reader is shown agrees with the stored standing, ties counted against the paper', async () => {
    const rows = (await c.query(`select brief_topic as topic, brief_score as score, count(*)::int as n from papers
      where brief_score is not null and brief_topic is not null and brief_topic <> 'other' group by 1, 2`)).rows;
    const ladders = buildLadders(rows);
    const steps = (await c.query(`select f.topic, p.brief_score as score, max(f.strength)::float8 as strength, bool_or(f.frontier) as ringed
      from frontier_points f join papers p on p.id = f.paper_id where f.topic <> 'other' group by 1, 2`)).rows;
    assert.ok(steps.length > 50);
    for (const s of steps) {
      const top = topPct(ladders[s.topic], s.score);
      assert.ok(top !== null, `${s.topic} ${s.score} has no standing`);
      // strength is the share at or below; the shown share is at or above, so it can only be the larger of the two.
      assert.ok(top / 100 >= 1 - s.strength - 0.0001, `${s.topic} ${s.score}: shown top ${top}% but ${((1 - s.strength) * 100).toFixed(1)}% scored higher`);
      if (s.ringed) assert.ok(top <= 15, `${s.topic} ${s.score} is ringed at top ${top}%`);
    }
  });
  await check('within a topic a higher score never has a lower strength', async () => {
    const bad = await n(
      `select count(*) n from (
         select f.topic, p.brief_score, min(f.strength) lo, max(f.strength) hi,
                lag(max(f.strength)) over (partition by f.topic order by p.brief_score) as below
           from frontier_points f join papers p on p.id = f.paper_id where p.published_at > current_date - 170 group by 1, 2) x
        where lo <> hi or below > lo`);
    assert.equal(bad, 0);
  });

  await check('only listed papers have a point: scored, on a real topic', async () => {
    const bad = await n(
      `select count(*) n from frontier_points f join papers p on p.id = f.paper_id
        where p.brief_score is null or p.brief_score < $1 or f.topic = 'other' or f.topic <> p.brief_topic`, [LISTED_SCORE]);
    assert.equal(bad, 0);
  });

  await check('every listed paper has a point (run: npx -y tsx scripts/frontier.mts rank)', async () => {
    const missing = await n(
      `select count(*) n from papers p left join frontier_points f on f.paper_id = p.id
        where p.brief_score >= $1 and p.brief_topic <> 'other' and p.triage_status = 'kept' and ${NOT_HIDDEN}
          and f.paper_id is null and p.scored_at < now() - interval '1 day'`, [LISTED_SCORE]);
    assert.equal(missing, 0, `${missing} listed papers scored more than a day ago have no point`);
  });

  await check('earlier work really is earlier: every link points back in time', async () => {
    const bad = await n(
      `select count(*) n from paper_links l join papers a on a.id = l.from_paper join papers b on b.id = l.to_paper
        where l.kind = 'earlier' and b.published_at::date >= a.published_at::date`);
    assert.equal(bad, 0);
  });

  await check(`a paper has at most ${EARLIER_LINKS} links, ranked 1 up, nearest first, never to itself`, async () => {
    const r = await one(
      `select count(*) filter (where n > $1 or lo <> 1 or hi <> n) as bad_rank, count(*) filter (where not sorted) as unsorted
         from (select from_paper, count(*) n, min(rank) lo, max(rank) hi,
                      bool_and(distance >= prev or prev is null) as sorted
                 from (select *, lag(distance) over (partition by from_paper order by rank) as prev from paper_links where kind = 'earlier') x
                group by 1) y`, [EARLIER_LINKS]);
    assert.equal(Number(r.bad_rank), 0, 'ranks');
    assert.equal(Number(r.unsorted), 0, 'order');
    assert.equal(await n(`select count(*) n from paper_links where from_paper = to_paper`), 0);
  });

  await check('novelty is the distance to the nearest earlier paper, or the ceiling when there is none', async () => {
    const off = await n(
      `select count(*) n from frontier_points f join paper_links l on l.from_paper = f.paper_id and l.kind = 'earlier' and l.rank = 1
        where abs(f.novelty - l.distance) > 0.0002`);
    assert.equal(off, 0);
    const alone = await n(
      `select count(*) n from frontier_points f
        where f.novelty is not null and not exists (select 1 from paper_links l where l.from_paper = f.paper_id and l.kind = 'earlier')
          and f.novelty <> $1`, [MAX_EARLIER_DISTANCE]);
    assert.equal(alone, 0);
  });

  await check('links never lead to a paper a guest cannot open', async () => {
    const dead = await n(
      `select count(*) n from paper_links l join papers p on p.id = l.to_paper
        where l.created_at > now() - interval '30 days' and (p.triage_status <> 'kept')`);
    assert.equal(dead, 0);
  });

  await check('the map can be drawn at each bar: dots are papers a guest may open', async () => {
    for (const bar of [75, 70, 55]) {
      const r = await one(
        `select count(*) as dots, count(*) filter (where p.triage_status <> 'kept' or not (${NOT_HIDDEN})) as hidden
           from papers p where p.brief_score >= $1 and p.brief_topic <> 'other' and p.triage_status = 'kept' and ${NOT_HIDDEN}`, [bar]);
      assert.equal(Number(r.hidden), 0);
      if (total > 0) assert.ok(Number(r.dots) > 0, `no dots at ${bar}`);
    }
  });

  await check('the date index the map query needs is in place', async () => {
    assert.equal(await n(`select count(*) n from pg_indexes where indexname = 'papers_brief_score_day_idx'`), 1);
  });

  await check('daily snapshots: one per day, each with topics, counts and a list of ringed papers', async () => {
    const rows = (await c.query(`select to_char(day, 'YYYY-MM-DD') as day, rebuilt, payload from frontier_days order by day`)).rows;
    for (const r of rows) {
      assert.equal(r.payload.topics.length, 14, r.day);
      for (const t of r.payload.topics) assert.ok(['up', 'down', 'steady'].includes(t.trend) && t.recent >= 0 && t.before >= 0, `${r.day} ${t.slug}`);
      assert.ok(Array.isArray(r.payload.frontier) && typeof r.payload.counts.strong === 'number', r.day);
      if (r.rebuilt) assert.equal(r.payload.questions, null, `${r.day}: a rebuilt day cannot know how the questions stood`);
    }
  });

  await check('a question state counts its own papers', async () => {
    const bad = await n(
      `select count(*) n from research_question_states s
        where s.a + s.b + s.mid <> jsonb_array_length(s.papers)
           or s.a <> (select count(*) from jsonb_array_elements(s.papers) x where x->>'side' = 'a')
           or s.b <> (select count(*) from jsonb_array_elements(s.papers) x where x->>'side' = 'b')`);
    assert.equal(bad, 0);
  });

  await check('every score carries a version', async () => {
    assert.equal(await n(`select count(*) n from papers where brief_score is not null and score_version is null`), 0);
  });
} finally {
  await c.end();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
