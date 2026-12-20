import { one, q } from '../db';
import { FLAG_BRIEF, FLAG_FRONTIER, buildLadders, dayIndex, type FrontierDay, type Ladder, type MethodStats, type WireDot } from '../research/frontier/core';
import type { ItemLink } from '../research/preprint/core';
import { TOPIC_SLUGS } from '../research/preprint/topics';
import { NOT_HIDDEN } from './preprint';

// The Frontier map's reads (migration 0094). Everything here is publishable,
// by the same tests as the paper page: kept, and not hidden by hand. Never
// select review_note, rigor_prior, raw_content or the writer's notes.

const SHOWN = `p.triage_status = 'kept' and ${NOT_HIDDEN}`;
const IN_BRIEF = `(select i.*, s.day from preprint_items i join preprint_issues s on s.id = i.issue_id and s.status = 'published')`;

export interface FrontierRange { first: string; last: string; issueDays: string[] }

// The map runs from the first scored paper to the newest paper or issue.
export async function getFrontierRange(): Promise<FrontierRange | null> {
  const row = await one<{ first: string | null; last: string | null; issue_days: string[] }>(
    `select to_char(min(p.published_at), 'YYYY-MM-DD') as first,
            to_char(greatest(max(p.published_at)::date, (select max(day) from preprint_issues where status = 'published')), 'YYYY-MM-DD') as last,
            coalesce((select array_agg(to_char(day, 'YYYY-MM-DD') order by day) from preprint_issues where status = 'published'), '{}') as issue_days
       from papers p where p.brief_score >= 55 and p.brief_topic <> 'other' and ${SHOWN}`
  );
  return row?.first && row.last ? { first: row.first, last: row.last, issueDays: row.issue_days } : null;
}

// Every paper at or above a score bar, as the map draws it.
export async function getFrontierDots(first: string, minScore: number): Promise<WireDot[]> {
  const rows = await q<{ id: string; day: string; score: number; topic: string; brief: boolean; frontier: boolean; line: string }>(
    `select p.id::text as id, to_char(p.published_at, 'YYYY-MM-DD') as day, p.brief_score as score, p.brief_topic as topic,
            (i.id is not null) as brief, coalesce(f.frontier, false) as frontier,
            case when p.brief_score >= 70 then left(coalesce(i.headline, p.brief_line, p.title), 150) else '' end as line
       from papers p
       left join ${IN_BRIEF} i on i.paper_id = p.id
       left join frontier_points f on f.paper_id = p.id
      where p.brief_score >= $2 and p.brief_topic <> 'other' and ${SHOWN} and p.published_at >= $1::date
      order by p.published_at, p.brief_score desc, p.id`,
    [first, minScore]
  );
  return rows.flatMap((r): WireDot[] => {
    const topic = TOPIC_SLUGS.indexOf(r.topic as (typeof TOPIC_SLUGS)[number]);
    return topic < 0 ? [] : [[r.id, dayIndex(first, r.day), r.score, topic, (r.brief ? FLAG_BRIEF : 0) | (r.frontier ? FLAG_FRONTIER : 0), r.line]];
  });
}

export interface NearPaper { id: string; line: string; day: string; topic: string; score: number | null; distance: number }
export interface FrontierPaper {
  id: string; arxiv_id: string | null; url: string | null; title: string; line: string | null; topic: string | null; score: number | null; day: string | null;
  authors: string[]; author_count: number;
  strength: number | null; novelty_pct: number | null; frontier: boolean;
  headline: string | null; takeaway: string | null; why: string | null; but: string | null; links: ItemLink[]; issue_day: string | null;
  questions: { id: string; question: string; side_a: string; side_b: string; side: 'a' | 'b' | 'between'; why: string }[];
  earlier: NearPaper[]; later: NearPaper[];
}

const NEAR = `e.id::text as id, left(coalesce(ei.headline, e.brief_line, e.title), 150) as line, to_char(e.published_at, 'YYYY-MM-DD') as day,
              coalesce(e.brief_topic, 'other') as topic, e.brief_score as score, l.distance::float8 as distance`;

// One paper, for the panel beside the map: what it found, where it stands,
// what it argues for, and the work nearest to it before and after.
export async function getFrontierPaper(id: string): Promise<FrontierPaper | null> {
  const paper = await one<Omit<FrontierPaper, 'questions' | 'earlier' | 'later'>>(
    `select p.id::text as id, p.arxiv_id, p.url, p.title, p.brief_line as line, p.brief_topic as topic, p.brief_score as score,
            to_char(p.published_at, 'YYYY-MM-DD') as day,
            coalesce((select array_agg(a) from (select jsonb_array_elements_text(p.authors) a limit 3) x), '{}') as authors,
            coalesce(jsonb_array_length(p.authors), 0) as author_count,
            f.strength::float8 as strength, f.novelty_pct::float8 as novelty_pct, coalesce(f.frontier, false) as frontier,
            i.headline, i.takeaway, i.why, i.but, coalesce(i.links, '[]'::jsonb) as links, to_char(i.day, 'YYYY-MM-DD') as issue_day
       from papers p
       left join frontier_points f on f.paper_id = p.id
       left join ${IN_BRIEF} i on i.paper_id = p.id
      where p.id = $1 and ${SHOWN}`,
    [id]
  );
  if (!paper) return null;
  const [questions, earlier, later] = await Promise.all([
    q<FrontierPaper['questions'][number]>(
      `select r.id::text as id, r.question, r.side_a, r.side_b, x.side, x.why
         from research_questions r, jsonb_to_recordset(r.papers) as x(paper_id uuid, side text, why text)
        where r.live and x.paper_id = $1 order by r.position`,
      [id]
    ),
    q<NearPaper>(
      `select ${NEAR} from paper_links l join papers e on e.id = l.to_paper left join preprint_items ei on ei.paper_id = e.id
        where l.from_paper = $1 and l.kind = 'earlier' and e.triage_status = 'kept' and ${NOT_HIDDEN.replaceAll('p.', 'e.')}
        order by l.rank`,
      [id]
    ),
    q<NearPaper>(
      `select ${NEAR} from paper_links l join papers e on e.id = l.from_paper left join preprint_items ei on ei.paper_id = e.id
        where l.to_paper = $1 and l.kind = 'earlier' and e.brief_score >= 55 and e.triage_status = 'kept' and ${NOT_HIDDEN.replaceAll('p.', 'e.')}
        order by l.distance limit 4`,
      [id]
    ),
  ]);
  return { ...paper, questions, earlier, later };
}

// The numbers the explainer quotes.
export async function getFrontierStats(): Promise<Omit<MethodStats, 'first' | 'topics'> & { first: string | null }> {
  const row = await one<{ scored: number; at_pick: number; listed: number; strong: number; frontier: number; first: string | null }>(
    `select (select count(*)::int from papers where brief_score is not null) as scored,
            (select count(*)::int from papers where brief_score >= 70) as at_pick,
            count(*)::int as listed, count(*) filter (where p.brief_score >= 75)::int as strong,
            count(*) filter (where f.frontier)::int as frontier, to_char(min(p.published_at), 'YYYY-MM-DD') as first
       from frontier_points f join papers p on p.id = f.paper_id where ${SHOWN}`
  );
  const r = row ?? { scored: 0, at_pick: 0, listed: 0, strong: 0, frontier: 0, first: null };
  return { scored: r.scored, listed: r.listed, strong: r.strong, frontier: r.frontier, shareAtPick: r.scored ? r.at_pick / r.scored : 0, first: r.first };
}

// How scores stand inside each topic, and the lowest ringed score in each.
// The ladder counts every scored paper on the topic, the same population the
// ring's own test ranks (rankFrontier), so the two can never disagree.
export async function getFrontierStanding(): Promise<{ ladders: Record<string, Ladder>; ringBars: { topic: string; score: number }[] }> {
  const [rows, ringBars] = await Promise.all([
    q<{ topic: string; score: number; n: number }>(
      `select brief_topic as topic, brief_score as score, count(*)::int as n from papers
        where brief_score is not null and brief_topic is not null and brief_topic <> 'other' group by 1, 2`
    ),
    q<{ topic: string; score: number }>(
      `select f.topic, min(p.brief_score)::int as score from frontier_points f join papers p on p.id = f.paper_id
        where f.frontier and ${SHOWN} group by 1`
    ),
  ]);
  return { ladders: buildLadders(rows), ringBars };
}

export interface Leader { id: string; topic: string; score: number; line: string; day: string }

// The ringed papers of the days up to `end`, strongest first.
export async function getFrontierLeaders(end: string, days: number, limit: number): Promise<Leader[]> {
  return q<Leader>(
    `select p.id::text as id, p.brief_topic as topic, p.brief_score as score, to_char(p.published_at, 'YYYY-MM-DD') as day,
            left(coalesce(i.headline, p.brief_line, p.title), 170) as line
       from frontier_points f join papers p on p.id = f.paper_id left join preprint_items i on i.paper_id = p.id
      where f.frontier and ${SHOWN} and p.published_at > $1::date - $2::int and p.published_at < $1::date + 1
      order by p.brief_score desc, f.novelty_pct desc nulls last, p.id limit $3`,
    [end, days, limit]
  );
}

export async function getFrontierCounts(end: string, days: number): Promise<FrontierDay['counts']> {
  const row = await one<FrontierDay['counts']>(
    `select count(*)::int as listed, count(*) filter (where p.brief_score >= 75)::int as strong, count(*) filter (where f.frontier)::int as frontier
       from papers p left join frontier_points f on f.paper_id = p.id
      where p.brief_score >= 55 and p.brief_topic <> 'other' and ${SHOWN} and p.published_at > $1::date - $2::int and p.published_at < $1::date + 1`,
    [end, days]
  );
  return row ?? { listed: 0, strong: 0, frontier: 0 };
}

// The stored snapshot for a day, and the latest one before it.
export async function getFrontierDay(day: string): Promise<FrontierDay | null> {
  return (await one<{ payload: FrontierDay }>(`select payload from frontier_days where day = $1::date`, [day]))?.payload ?? null;
}
export async function getFrontierDayBefore(day: string): Promise<FrontierDay | null> {
  return (await one<{ payload: FrontierDay }>(`select payload from frontier_days where day < $1::date order by day desc limit 1`, [day]))?.payload ?? null;
}
export async function listFrontierDays(): Promise<string[]> {
  return (await q<{ day: string }>(`select to_char(day, 'YYYY-MM-DD') as day from frontier_days order by day`)).map((r) => r.day);
}
