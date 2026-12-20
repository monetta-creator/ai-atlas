import type { Compare } from '../newsletters/compare-core';
import { exec, one, q, withTx } from '../db';
import { SCORE_VERSION, type ItemLink } from '../research/preprint/core';
import type { WrittenItem } from '../research/preprint/write';

// Preprint's writers (migration 0090): paper scores, the issue being built,
// its items, and the topic notes.

export interface PaperScoreRow { id: string; score: number; topic: string; line: string | null }

// One statement per chunk. triage_status stays the library's visibility flag:
// 'kept' at or above the bar, 'rejected' below it. A paper already kept stays
// kept whatever it scores: other pages link to it, and old rejects are pruned.
export async function savePaperScores(rows: PaperScoreRow[], model: string, keepScore: number): Promise<void> {
  if (!rows.length) return;
  await exec(
    `update papers p
        set brief_score = s.score, brief_topic = s.topic, brief_line = s.line,
            triage_summary = coalesce(s.line, p.triage_summary),
            triage_status = case when s.score >= $3 or p.triage_status = 'kept' then 'kept' else 'rejected' end::paper_triage_t,
            triage_reason = case when p.triage_reason = 'in triage' then null else p.triage_reason end,
            scored_by = $2, scored_at = now(), score_version = $4, updated_at = now()
       from jsonb_to_recordset($1::jsonb) as s(id uuid, score int, topic text, line text)
      where p.id = s.id`,
    [JSON.stringify(rows), model, keepScore, SCORE_VERSION]
  );
}

export async function getOrCreatePreprintIssue(day: string): Promise<{ id: string; status: 'building' | 'published'; picks: string[] }> {
  const row = await one<{ id: string; status: 'building' | 'published'; picks: string[] }>(
    `insert into preprint_issues (day) values ($1::date)
     on conflict (day) do update set updated_at = now()
     returning id::text as id, status, picks`,
    [day]
  );
  if (!row) throw new Error('preprint issue not created');
  return row;
}

export async function setPreprintPicks(issueId: string, paperIds: string[], considered: number): Promise<void> {
  await exec(
    `update preprint_issues set picks = $2::jsonb, papers_considered = $3 where id = $1 and status = 'building'`,
    [issueId, JSON.stringify(paperIds), considered]
  );
}

// Position is the paper's rank among the picks, so papers written in parallel
// keep the editor's order whatever finishes first.
export async function addPreprintItem(issueId: string, paperId: string, position: number, w: WrittenItem): Promise<boolean> {
  const n = await exec(
    `insert into preprint_items (issue_id, paper_id, position, headline, takeaway, why, but, topics, links, notes, model)
     select $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11
      where exists (select 1 from preprint_issues where id = $1 and status = 'building')
     on conflict do nothing`,
    [issueId, paperId, position, w.headline, w.takeaway, w.why, w.but, w.topics, JSON.stringify(w.links satisfies ItemLink[]), JSON.stringify(w.notes), w.model]
  );
  return n > 0;
}

// Write one slot of an issue again, with the same paper or a different one.
export async function replacePreprintItem(day: string, position: number, paperId: string, w: WrittenItem): Promise<boolean> {
  const n = await exec(
    `update preprint_items i
        set paper_id = $3, headline = $4, takeaway = $5, why = $6, but = $7, topics = $8, links = $9::jsonb, notes = $10::jsonb, model = $11, compare = null, created_at = now()
       from preprint_issues s
      where s.id = i.issue_id and s.day = $1::date and i.position = $2
        and not exists (select 1 from preprint_items x where x.paper_id = $3 and x.id <> i.id)`,
    [day, position, paperId, w.headline, w.takeaway, w.why, w.but, w.topics, JSON.stringify(w.links), JSON.stringify(w.notes), w.model]
  );
  return n > 0;
}

// The two numbers an item compares (migration 0092), or null for none.
export async function setPreprintCompares(issueId: string, rows: { paper_id: string; compare: Compare | null }[]): Promise<void> {
  for (const r of rows) {
    await exec(`update preprint_items set compare = $3::jsonb where issue_id = $1 and paper_id = $2`, [issueId, r.paper_id, r.compare && JSON.stringify(r.compare)]);
  }
}

// Publish with positions closed up to 1..n and anything past the issue size
// dropped. Returns false when someone else already published it.
export async function publishPreprintIssue(issueId: string, size: number, publishedAt?: string): Promise<boolean> {
  return withTx(async (c) => {
    const lock = await c.query(`select status from preprint_issues where id = $1 for update`, [issueId]);
    if (lock.rows[0]?.status !== 'building') return false;
    const { rows } = await c.query(`select id from preprint_items where issue_id = $1 order by position`, [issueId]);
    if (!rows.length) return false;
    const extra = rows.slice(size).map((r) => r.id);
    if (extra.length) await c.query(`delete from preprint_items where id = any($1::uuid[])`, [extra]);
    // Two passes: the unique (issue_id, position) key is checked row by row.
    await c.query(`update preprint_items set position = -position - 1 where issue_id = $1`, [issueId]);
    for (const [i, r] of rows.slice(0, size).entries()) {
      await c.query(`update preprint_items set position = $2 where id = $1`, [r.id, i + 1]);
    }
    await c.query(
      `update preprint_issues set status = 'published', published_at = coalesce($2::timestamptz, now()) where id = $1`,
      [issueId, publishedAt ?? null]
    );
    return true;
  });
}

export async function saveTopicNote(topic: string, points: { text: string; paper_ids: string[] }[], model: string): Promise<void> {
  const ids = [...new Set(points.flatMap((p) => p.paper_ids))];
  await exec(
    `insert into preprint_topic_notes (topic, points, paper_ids, model, updated_at)
     values ($1, $2::jsonb, $3::uuid[], $4, now())
     on conflict (topic) do update
        set points = excluded.points, paper_ids = excluded.paper_ids, model = excluded.model, updated_at = now()`,
    [topic, JSON.stringify(points), ids, model]
  );
}

// Save and Hide: the two things the maintainer can do to a paper. Both are
// plain flags on papers.review_status; neither gates publishing.
export async function setPaperMark(paperId: string, mark: 'saved' | 'hidden' | null): Promise<void> {
  await exec(
    `update papers
        set review_status = case $2 when 'saved' then 'tracked' when 'hidden' then 'dismissed' else 'pending' end::paper_review_t,
            review_basis = null, reviewed_at = case when $2 is null then null else now() end, updated_at = now()
      where id = $1`,
    [paperId, mark]
  );
}

export async function setPullOk(runId: string, ok: boolean): Promise<void> {
  await exec(`update research_runs set pull_ok = $2 where id = $1`, [runId, ok]);
}

export async function lastGoodPullDay(before: string): Promise<string | null> {
  const rows = await q<{ day: string }>(
    `select to_char(day, 'YYYY-MM-DD') as day from research_runs
      where day is not null and day < $1::date and pull_ok order by day desc limit 1`,
    [before]
  );
  return rows[0]?.day ?? null;
}

// Replace the running set of open questions. A kept question is updated in
// place and keeps its age; one left out stops being live but stays on record.
export async function saveQuestions(
  rows: { id: string | null; question: string; side_a: string; side_b: string; summary: string; papers: { paper_id: string; side: string; why: string }[] }[],
  model: string
): Promise<void> {
  await withTx(async (c) => {
    await c.query(`update research_questions set live = false where live`);
    for (const [i, r] of rows.entries()) {
      const values = [r.question, r.side_a, r.side_b, r.summary, JSON.stringify(r.papers), i, model];
      let id = r.id;
      if (id) {
        await c.query(
          `update research_questions set question = $1, side_a = $2, side_b = $3, summary = $4, papers = $5::jsonb, position = $6, model = $7, live = true, updated_at = now() where id = $8`,
          [...values, id]
        );
      } else {
        const made = await c.query(
          `insert into research_questions (question, side_a, side_b, summary, papers, position, model) values ($1, $2, $3, $4, $5::jsonb, $6, $7) returning id::text as id`,
          values
        );
        id = made.rows[0]?.id ?? null;
      }
      // The row above keeps only the latest state; this keeps how it stood
      // each time (migration 0094), so the map can show a question moving.
      const on = (side: string) => r.papers.filter((p) => p.side === side).length;
      if (id) {
        await c.query(
          `insert into research_question_states (question_id, summary, papers, a, b, mid) values ($1, $2, $3::jsonb, $4, $5, $6)
           on conflict (question_id, as_of) do update set summary = excluded.summary, papers = excluded.papers, a = excluded.a, b = excluded.b, mid = excluded.mid`,
          [id, r.summary, JSON.stringify(r.papers), on('a'), on('b'), on('between')]
        );
      }
    }
  });
}
