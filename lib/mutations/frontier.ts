import { exec, q, withTx } from '../db';
import { NOT_HIDDEN } from '../data/preprint';
import { EARLIER_LINKS, FRONTIER_RULE, LISTED_SCORE, MAX_EARLIER_DISTANCE } from '../research/frontier/core';

// Writes for the Frontier map (migration 0094). No model call anywhere here:
// strength is a rank over stored scores, novelty a distance between stored
// embeddings.

const LISTED = `p.brief_score >= ${LISTED_SCORE} and p.brief_topic <> 'other' and p.triage_status = 'kept' and ${NOT_HIDDEN}`;

// Listed papers that have an embedding but no novelty yet, newest first.
export async function getPapersNeedingNovelty(limit: number): Promise<string[]> {
  const rows = await q<{ id: string }>(
    `select p.id::text as id from papers p
       left join frontier_points f on f.paper_id = p.id
      where ${LISTED} and f.novelty is null
        and exists (select 1 from embeddings e where e.kind = 'paper' and e.record_id = p.id::text and e.chunk_no = 0)
      order by p.published_at desc, p.id limit $1`,
    [limit]
  );
  return rows.map((r) => r.id);
}

export interface EarlierLink { id: string; d: number }

// The nearest papers published on an earlier day, by meaning. One vector
// index lookup; the filter runs on its 80 nearest, which is why a paper with
// nothing earlier among them gets an empty list (and the widest novelty).
async function nearestEarlier(ids: string[]): Promise<Map<string, EarlierLink[]>> {
  const out = new Map<string, EarlierLink[]>();
  await withTx(async (c) => {
    await c.query(`set local statement_timeout = '20s'`);
    await c.query(`set local hnsw.ef_search = 100`);
    for (const id of ids) {
      const r = await c.query(
        `with me as (
           select e.vec, p.published_at::date as day from embeddings e join papers p on p.id = $1::uuid
            where e.kind = 'paper' and e.record_id = $1::text and e.chunk_no = 0 limit 1),
         near as (
           select e.record_id, e.vec <=> (select vec from me) as d from embeddings e
            where e.kind = 'paper' and e.chunk_no = 0
            order by e.vec <=> (select vec from me) limit 80)
         select n.record_id as id, n.d::float8 as d from near n
           join papers p on p.id = n.record_id::uuid
          where n.record_id <> $1::text and p.published_at::date < (select day from me)
            and p.triage_status = 'kept' and ${NOT_HIDDEN}
          order by n.d limit ${EARLIER_LINKS}`,
        [id]
      );
      out.set(id, r.rows as EarlierLink[]);
    }
  });
  return out;
}

// Novelty and the earlier-work links for a batch of papers. A paper with no
// earlier neighbour in reach is as new as the scale goes.
export async function placePapers(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const near = await nearestEarlier(ids);
  const points = ids.map((id) => ({ id, novelty: Number(Math.min(1, near.get(id)?.[0]?.d ?? MAX_EARLIER_DISTANCE).toFixed(4)) }));
  const links = ids.flatMap((id) => (near.get(id) ?? []).map((l, i) => ({ from: id, to: l.id, d: Number(l.d.toFixed(4)), rank: i + 1 })));
  await withTx(async (c) => {
    await c.query(
      `insert into frontier_points (paper_id, topic, strength, novelty)
       select p.id, p.brief_topic, 0, s.novelty from jsonb_to_recordset($1::jsonb) as s(id uuid, novelty numeric) join papers p on p.id = s.id
       on conflict (paper_id) do update set novelty = excluded.novelty, computed_at = now()`,
      [JSON.stringify(points)]
    );
    await c.query(`delete from paper_links where kind = 'earlier' and from_paper = any($1::uuid[])`, [ids]);
    if (links.length) {
      await c.query(
        `insert into paper_links (from_paper, to_paper, kind, distance, rank)
         select s."from", s."to", 'earlier', s.d, s.rank from jsonb_to_recordset($1::jsonb) as s("from" uuid, "to" uuid, d numeric, rank smallint)
         on conflict do nothing`,
        [JSON.stringify(links)]
      );
    }
  });
  return ids.length;
}

// Every listed paper gets a point; then the three ranks are set for all of
// them in one pass each. Cheap (a window over the scored papers), so it runs
// whole every time and a late score or a hidden paper cannot leave it stale.
export async function rankFrontier(): Promise<{ points: number; frontier: number }> {
  await exec(
    `with ranked as (
       select id, cume_dist() over (partition by brief_topic order by brief_score) as strength
         from papers where brief_score is not null and brief_topic is not null)
     insert into frontier_points (paper_id, topic, strength)
     select p.id, p.brief_topic, round(r.strength::numeric, 4) from papers p join ranked r on r.id = p.id
      where ${LISTED}
     on conflict (paper_id) do update set topic = excluded.topic, strength = excluded.strength`
  );
  // Novelty is ranked among papers of the same week: early papers have less
  // library behind them, so every distance from that time runs long.
  await exec(
    `with ranked as (
       select f.paper_id, percent_rank() over (partition by date_trunc('week', p.published_at) order by f.novelty) as pct
         from frontier_points f join papers p on p.id = f.paper_id where f.novelty is not null)
     update frontier_points f set novelty_pct = round(r.pct::numeric, 4) from ranked r where r.paper_id = f.paper_id and f.novelty_pct is distinct from round(r.pct::numeric, 4)`
  );
  await exec(
    `update frontier_points f set frontier = x.is_frontier
       from (select f2.paper_id,
                    (p.brief_score >= $1 and f2.strength >= $2 and coalesce(f2.novelty_pct, 0) >= $3) as is_frontier
               from frontier_points f2 join papers p on p.id = f2.paper_id) x
      where x.paper_id = f.paper_id and f.frontier is distinct from x.is_frontier`,
    [FRONTIER_RULE.minScore, FRONTIER_RULE.minStrength, FRONTIER_RULE.minNoveltyPct]
  );
  const rows = await q<{ points: number; frontier: number }>(
    `select count(*)::int as points, count(*) filter (where frontier)::int as frontier from frontier_points`
  );
  return rows[0] ?? { points: 0, frontier: 0 };
}

// Place whatever is waiting, then rank. Safe to call again at any time.
export async function refreshFrontier(opts: { deadlineAt: number; batch?: number; max?: number; onBatch?: (done: number) => void }): Promise<{ placed: number; points: number; frontier: number; left: boolean }> {
  const batch = opts.batch ?? 20;
  let placed = 0;
  let left = false;
  while (placed < (opts.max ?? 400)) {
    if (Date.now() >= opts.deadlineAt) { left = true; break; }
    const ids = await getPapersNeedingNovelty(batch);
    if (!ids.length) break;
    placed += await placePapers(ids);
    opts.onBatch?.(placed);
    if (ids.length < batch) break;
  }
  const ranks = await rankFrontier();
  return { placed, ...ranks, left };
}

// The day's snapshot, written when the issue publishes. The same day written
// again replaces itself (a later window may publish a fuller issue).
export async function saveFrontierDay(day: string, payload: unknown, rebuilt = false): Promise<void> {
  await exec(
    `insert into frontier_days (day, payload, rebuilt) values ($1::date, $2::jsonb, $3)
     on conflict (day) do update set payload = excluded.payload, rebuilt = excluded.rebuilt, created_at = now()
      where frontier_days.rebuilt or not excluded.rebuilt`,
    [day, JSON.stringify(payload), rebuilt]
  );
}
