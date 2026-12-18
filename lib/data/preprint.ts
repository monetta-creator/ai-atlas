import { cache } from 'react';
import { one, q } from '../db';
import type { ItemLink } from '../research/preprint/core';

// Preprint's public reads (migration 0090). Everything here is publishable:
// never select review_note, rigor_prior, raw_content or the writer's notes.

export interface PreprintItem {
  paper_id: string; arxiv_id: string | null; title: string;
  headline: string; takeaway: string; why: string; but: string;
  topics: string[]; links: ItemLink[]; position: number; day: string;
}
export interface PreprintIssue { day: string; papers_considered: number; published_at: string | null; items: PreprintItem[] }
export interface PaperLine {
  id: string; arxiv_id: string | null; title: string; line: string | null; headline: string | null;
  topic: string | null; score: number | null; published_at: string | null;
}

// Hidden means the maintainer hid this one paper. The old desk's bulk and
// policy dismissals carry a review_basis and hide nothing.
export const NOT_HIDDEN = `not (p.review_status = 'dismissed' and p.review_basis is null)`;

const ITEM_COLUMNS = `
  i.paper_id::text as paper_id, p.arxiv_id, p.title, i.headline, i.takeaway, i.why, i.but, i.topics, i.links, i.position,
  to_char(s.day, 'YYYY-MM-DD') as day`;

const LINE_COLUMNS = `
  p.id::text as id, p.arxiv_id, p.title, p.brief_line as line, i.headline, p.brief_topic as topic,
  p.brief_score as score, to_char(p.published_at, 'YYYY-MM-DD') as published_at`;

export const getPreprintIssue = cache(async (day?: string | null): Promise<PreprintIssue | null> => {
  const issue = await one<{ id: string; day: string; papers_considered: number; published_at: string | null }>(
    `select id::text as id, to_char(day, 'YYYY-MM-DD') as day, papers_considered, published_at::text as published_at
       from preprint_issues
      where status = 'published' and ($1::date is null or day = $1::date)
      order by day desc limit 1`,
    [day ?? null]
  );
  if (!issue) return null;
  const items = await q<PreprintItem>(
    `select ${ITEM_COLUMNS} from preprint_items i
       join preprint_issues s on s.id = i.issue_id
       join papers p on p.id = i.paper_id
      where i.issue_id = $1 and ${NOT_HIDDEN} order by i.position`,
    [issue.id]
  );
  return { day: issue.day, papers_considered: issue.papers_considered, published_at: issue.published_at, items };
});

export async function listPreprintIssues(limit = 10, before?: string): Promise<{ day: string; headlines: string[] }[]> {
  return q(
    `select to_char(s.day, 'YYYY-MM-DD') as day,
            coalesce(array_agg(i.headline order by i.position) filter (where p.id is not null), '{}') as headlines
       from preprint_issues s
       left join preprint_items i on i.issue_id = s.id
       left join papers p on p.id = i.paper_id and ${NOT_HIDDEN}
      where s.status = 'published' and ($2::date is null or s.day < $2::date)
      group by s.day order by s.day desc limit $1`,
    [limit, before ?? null]
  );
}

export async function getPreprintNeighbours(day: string): Promise<{ prev: string | null; next: string | null }> {
  const row = await one<{ prev: string | null; next: string | null }>(
    `select (select to_char(max(day), 'YYYY-MM-DD') from preprint_issues where status = 'published' and day < $1::date) as prev,
            (select to_char(min(day), 'YYYY-MM-DD') from preprint_issues where status = 'published' and day > $1::date) as next`,
    [day]
  );
  return row ?? { prev: null, next: null };
}

export async function getPreprintItemForPaper(paperId: string): Promise<PreprintItem | null> {
  return one<PreprintItem>(
    `select ${ITEM_COLUMNS} from preprint_items i
       join preprint_issues s on s.id = i.issue_id and s.status = 'published'
       join papers p on p.id = i.paper_id
      where i.paper_id = $1`,
    [paperId]
  );
}

// "Also worth a look": the best-scored papers of the last few days that did
// not make the brief. Only ones with a plain line; a bare title helps no one.
export async function getRunnersUp(day: string, limit = 8): Promise<PaperLine[]> {
  return q<PaperLine>(
    `select ${LINE_COLUMNS} from papers p
       left join preprint_items i on i.paper_id = p.id
      where p.brief_score >= 70 and p.brief_line is not null and p.brief_topic <> 'other' and i.id is null
        and p.published_at between $1::date - 5 and $1::date and ${NOT_HIDDEN}
      order by p.brief_score desc, p.published_at desc limit $2`,
    [day, limit]
  );
}

export async function getTopicCounts(days = 90): Promise<Record<string, number>> {
  const rows = await q<{ topic: string; n: number }>(
    `select p.brief_topic as topic, count(*)::int as n from papers p
      where p.brief_score >= 70 and p.published_at > current_date - $1::int and ${NOT_HIDDEN}
      group by 1`,
    [days]
  );
  return Object.fromEntries(rows.map((r) => [r.topic, r.n]));
}

export interface TopicNote { topic: string; points: { text: string; paper_ids: string[] }[]; updated_at: string }

export async function getTopicNote(topic: string): Promise<TopicNote | null> {
  return one<TopicNote>(
    `select topic, points, updated_at::text as updated_at from preprint_topic_notes where topic = $1`, [topic]
  );
}

export async function listTopicLeads(): Promise<Record<string, string>> {
  const rows = await q<{ topic: string; lead: string | null }>(
    `select topic, points->0->>'text' as lead from preprint_topic_notes`
  );
  return Object.fromEntries(rows.filter((r) => r.lead).map((r) => [r.topic, r.lead as string]));
}

export async function getTopicItems(topic: string, limit = 12): Promise<PreprintItem[]> {
  return q<PreprintItem>(
    `select ${ITEM_COLUMNS} from preprint_items i
       join preprint_issues s on s.id = i.issue_id and s.status = 'published'
       join papers p on p.id = i.paper_id
      where $1 = any(i.topics) and ${NOT_HIDDEN}
      order by s.day desc, i.position limit $2`,
    [topic, limit]
  );
}

export async function getTopicPapers(topic: string, limit = 25): Promise<PaperLine[]> {
  return q<PaperLine>(
    `select ${LINE_COLUMNS} from papers p
       left join preprint_items i on i.paper_id = p.id
      where p.brief_topic = $1 and p.brief_score >= 70 and p.brief_line is not null and i.id is null and ${NOT_HIDDEN}
      order by date_trunc('week', p.published_at) desc, p.brief_score desc limit $2`,
    [topic, limit]
  );
}

// Search the library in words. Papers with a plain line come first: they are
// the ones a reader can tell apart without opening.
export async function searchPapers(query: string, limit = 40): Promise<PaperLine[]> {
  const text = query.trim().slice(0, 200);
  if (text.length < 2) return [];
  return q<PaperLine>(
    `select ${LINE_COLUMNS} from papers p
       left join preprint_items i on i.paper_id = p.id,
       websearch_to_tsquery('english', $1) tsq
      where p.triage_status = 'kept' and ${NOT_HIDDEN}
        and (p.search_tsv @@ tsq or p.title ilike '%' || $3 || '%' or p.arxiv_id = $1)
      order by (i.id is not null) desc, (p.brief_line is not null) desc,
               ts_rank(p.search_tsv, tsq) * (1 + coalesce(p.brief_score, 50) / 100.0) desc, p.published_at desc
      limit $2`,
    [text, limit, text.replace(/[\\%_]/g, (c) => `\\${c}`)]
  );
}

export async function getSavedPapers(limit = 60): Promise<PaperLine[]> {
  return q<PaperLine>(
    `select ${LINE_COLUMNS} from papers p
       left join preprint_items i on i.paper_id = p.id
      where p.review_status = 'tracked'
      order by p.reviewed_at desc nulls last limit $1`,
    [limit]
  );
}

// ---- the engine's reads ------------------------------------------------------

export interface BriefCandidate {
  id: string; arxiv_id: string | null; url: string; title: string; abstract: string | null;
  comments: string | null; brief_topic: string | null; brief_score: number;
}

const CANDIDATE_COLUMNS = `p.id::text as id, p.arxiv_id, p.url, p.title, p.abstract, p.comments, p.brief_topic, p.brief_score`;

// Best first, with extra images-and-documents papers so that slot can fill.
export async function getBriefCandidates(day: string, days: number, minScore: number): Promise<BriefCandidate[]> {
  return q<BriefCandidate>(
    `with pool as (
       select ${CANDIDATE_COLUMNS}, p.published_at,
              row_number() over (order by p.brief_score desc, p.published_at desc) as rank,
              row_number() over (partition by (p.brief_topic in ('vision', 'documents')) order by p.brief_score desc, p.published_at desc) as visual_rank
         from papers p
        where p.origin = 'arxiv' and p.brief_score >= $3 and p.brief_topic <> 'other'
          and p.published_at between $1::date - $2::int and $1::date
          and ${NOT_HIDDEN}
          and not exists (select 1 from preprint_items i where i.paper_id = p.id))
     select id, arxiv_id, url, title, abstract, comments, brief_topic, brief_score from pool
      where rank <= 45 or (brief_topic in ('vision', 'documents') and visual_rank <= 12)
      order by rank`,
    [day, days, minScore]
  );
}

export async function getBriefPapers(ids: string[]): Promise<BriefCandidate[]> {
  const rows = await q<BriefCandidate>(`select ${CANDIDATE_COLUMNS} from papers p where p.id = any($1::uuid[])`, [ids]);
  const by = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => by.get(id) ?? []);
}

export async function countScoredSince(day: string, days: number): Promise<number> {
  const row = await one<{ n: number }>(
    `select count(*)::int as n from papers where brief_score is not null and published_at between $1::date - $2::int and $1::date`,
    [day, days]
  );
  return row?.n ?? 0;
}

export async function getIssueProgress(issueId: string): Promise<{ paper_id: string; position: number }[]> {
  return q(`select paper_id::text as paper_id, position from preprint_items where issue_id = $1 order by position`, [issueId]);
}

export async function getTopicFindings(topic: string): Promise<{ id: string; text: string; day: string }[]> {
  return q(
    `select p.id::text as id, to_char(p.published_at, 'YYYY-MM-DD') as day,
            case when i.id is not null then i.headline || '. ' || i.takeaway || ' But: ' || i.but else p.brief_line end as text
       from papers p left join preprint_items i on i.paper_id = p.id
      where ${NOT_HIDDEN} and p.published_at > current_date - 75
        and ((i.id is not null and $1 = any(i.topics)) or (i.id is null and p.brief_topic = $1 and p.brief_score >= 75 and p.brief_line is not null))
      order by (i.id is not null) desc, p.published_at desc limit 40`,
    [topic]
  );
}

// What the paper page needs beyond getPaper: the plain line, the topic, and
// whether this one paper was hidden by hand.
export async function getPaperBrief(id: string): Promise<{ line: string | null; topic: string | null; hidden: boolean } | null> {
  return one(
    `select coalesce(p.brief_line, p.triage_summary) as line, p.brief_topic as topic, not (${NOT_HIDDEN}) as hidden
       from papers p where p.id = $1`,
    [id]
  );
}
