import { q, one } from '../db';
import type {
  Paper, ResearchRun, ResearchEngineRun, ResearchPrefs, ResearchThread, ThreadPaperRow, WatchlistRow, ResearchHealth, } from '../types';
import { RESEARCH_FEATURES } from '../research/budget';

// ===== Research section (migration 0023) =====================================
// Admin-first surface: no personal-layer stripping yet — every getter here is
// called from admin-gated pages/actions. When /research goes public, review_*,
// rigor_prior, and triage internals become the layer to strip.

// List reads omit the heavy columns (raw_content, extraction) — same discipline as
// signal_candidates. Dates cast to text (pg returns `date` as a JS Date otherwise).
const PAPER_LIST_COLUMNS = `
  id, origin, arxiv_id, url, run_id, source_id, title, abstract, authors, categories,
  comments, arxiv_version,
  to_char(published_at, 'YYYY-MM-DD') as published_at,
  to_char(arxiv_updated, 'YYYY-MM-DD') as arxiv_updated,
  triage_status, triage_reason, triage_summary, claim_touches, suggested_concepts, suggested_threads,
  fetched_via, rigor_prior, review_status, review_note, reviewed_at, signal_id,
  citation_count, citations_checked_at, author_hindex,
  agent_recommendation, agent_reason, agent_confidence, agent_cluster, agent_at::text as agent_at,
  created_at, updated_at`;

export async function getResearchRuns(limit = 15): Promise<ResearchRun[]> {
  return q<ResearchRun>(
    `select id, triggered_at, status, step, to_char(since_date, 'YYYY-MM-DD') as since_date,
            scanned_count, pulled_count, kept_count, rejected_count, error, created_at, updated_at
       from research_runs order by triggered_at desc limit $1`,
    [limit]
  );
}

// ---- Research engine (migration 0046) ---------------------------------------
// Reads for the day-keyed checkpointed engine (lib/research/engine.ts) and the
// home tracker. The engine row shares research_runs with the manual console
// flow (day null there); ENGINE_RUN_COLUMNS pulls only the columns the engine
// shape needs, cast the same way as getIntelRun/getScanRun.

const ENGINE_RUN_COLUMNS = `
  id::text as id, to_char(day, 'YYYY-MM-DD') as day, status, step,
  to_char(since_date, 'YYYY-MM-DD') as since_date,
  scanned_count, pulled_count, kept_count, rejected_count, notes, error, created_at, updated_at`;

// By id, for the engine's own advance loop and the console tick action (the
// getIntelRun precedent).
export async function getResearchRun(runId: string): Promise<ResearchEngineRun | null> {
  return one<ResearchEngineRun>(`select ${ENGINE_RUN_COLUMNS} from research_runs where id = $1`, [runId]);
}

// By day (defaults to today UTC), for the cron route's "already complete"
// check and the home tracker's day-grid style read.
export async function getResearchRunByDay(day?: string): Promise<ResearchEngineRun | null> {
  return one<ResearchEngineRun>(
    `select ${ENGINE_RUN_COLUMNS} from research_runs
      where day = coalesce($1::date, (now() at time zone 'utc')::date)`,
    [day ?? null]
  );
}

// The runtime switches. Missing row = enabled with no models selected (the
// getIntelPrefs idiom): the singleton is created lazily by the first toggle
// or picker save.
export async function getResearchPrefs(): Promise<ResearchPrefs> {
  const row = await one<ResearchPrefs>(
    `select enabled, triage_model, analysis_models from research_prefs where id = true`
  );
  return row ?? { enabled: true, triage_model: null, analysis_models: [] };
}

// The engine's 'analyze' step feed: the day's Preprint papers first, then the
// best-scored recent papers, until `cap` findings exist for the day. excludeIds
// keeps one invocation from retrying a paper that just failed.
export async function getNextAnalysisCandidates(day: string, excludeIds: string[], limit: number, cap: number): Promise<{ id: string }[]> {
  return q<{ id: string }>(
    `select p.id::text as id from papers p
       left join preprint_items i on i.paper_id = p.id
      where p.extraction is null and p.triage_status = 'kept' and p.origin = 'arxiv'
        and (i.id is not null or (p.brief_score >= 75 and p.brief_topic <> 'other'))
        and p.published_at >= $1::date - 8
        and not (p.review_status = 'dismissed' and p.review_basis is null)
        and not (p.id = any($2::uuid[]))
      order by (i.id is not null) desc, p.brief_score desc, p.published_at desc
      limit least($3::int, greatest(0, $4::int - (
        select count(*)::int from ai_cost_log
         where feature = 'research_analysis' and created_at >= date_trunc('day', now() at time zone 'utc'))))`,
    [day, excludeIds, limit, cap]
  );
}

// GLOBAL count (no run_id filter): the triage queue is shared across runs, so
// this reflects everything still awaiting triage regardless of which run
// pulled it in (mirrors claimPendingPapers/rejectExhaustedTriagePapers in
// lib/mutations/research.ts).
export async function countPendingPapers(): Promise<number> {
  const row = await one<{ n: string }>(
    `select count(*)::text as n from papers where triage_status = 'pending'`
  );
  return Number(row?.n ?? 0);
}

export async function getPaper(id: string): Promise<Paper | null> {
  return one<Paper>(
    `select ${PAPER_LIST_COLUMNS}, raw_content, extraction from papers where id = $1`,
    [id]
  );
}

// Triage digests: the concept and thread halves of the run-static system block.
export async function getConceptDigest(): Promise<{ slug: string; name: string; short_definition: string }[]> {
  return q(`select slug, name, short_definition from concepts order by slug`);
}

export async function getThreadDigest(): Promise<{ slug: string; title: string; question: string }[]> {
  return q(`select slug, title, question from research_threads where status = 'open' order by slug`);
}

// Phase 2 getters: the analysis path + the paper detail page.

export async function getSourceText(sourceId: string): Promise<string | null> {
  const row = await one<{ raw_text: string | null }>(
    `select raw_text from sources where id = $1`,
    [sourceId]
  );
  return row?.raw_text ?? null;
}

// Confirmed concept links, resolved against live concepts (a dangling slug degrades
// to name=null — the drift flag, same discipline as concept_claims).
export async function getPaperConcepts(
  paperId: string
): Promise<{ slug: string; name: string | null; status: string }[]> {
  return q(
    `select pc.concept_slug as slug, c.name, pc.status
       from paper_concepts pc
       left join concepts c on c.slug = pc.concept_slug
      where pc.paper_id = $1
      order by pc.created_at`,
    [paperId]
  );
}

// Phase 3: threads as pages.

export async function getThreadBySlug(slug: string): Promise<ResearchThread | null> {
  return one<ResearchThread>(
    `select id, slug, title, question, synthesis, status, created_at, updated_at
       from research_threads where slug = $1`,
    [slug]
  );
}

export async function getThreadPapers(threadId: string): Promise<ThreadPaperRow[]> {
  return q<ThreadPaperRow>(
    `select p.id, p.title, p.arxiv_id, p.url,
            to_char(p.published_at, 'YYYY-MM-DD') as published_at,
            tp.relation, tp.why, p.review_status, p.review_note,
            p.extraction->>'headline_claim' as headline,
            p.extraction->>'effect_size' as effect
       from thread_papers tp
       join papers p on p.id = tp.paper_id
      where tp.thread_id = $1 and tp.status = 'confirmed'
      order by p.published_at desc nulls last, p.created_at desc`,
    [threadId]
  );
}

export async function getThreadRevisions(
  threadId: string, limit = 10
): Promise<{ id: string; synthesis: string; trigger_note: string | null; created_at: string }[]> {
  return q(
    `select id, synthesis, trigger_note, created_at::text as created_at
       from thread_revisions where thread_id = $1
      order by created_at desc limit $2`,
    [threadId, limit]
  );
}

// The concept page's admin-only "recent research" pane: confirmed paper links.
export async function getPapersForConcept(
  slug: string, limit = 6
): Promise<{ id: string; title: string; arxiv_id: string | null; url: string; published_at: string | null; headline: string | null }[]> {
  return q(
    `select p.id, p.title, p.arxiv_id, p.url,
            to_char(p.published_at, 'YYYY-MM-DD') as published_at,
            p.extraction->>'headline_claim' as headline
       from paper_concepts pc
       join papers p on p.id = pc.paper_id
      where pc.concept_slug = $1 and pc.status = 'confirmed'
      order by p.published_at desc nulls last, p.created_at desc
      limit $2`,
    [slug, limit]
  );
}

// Phase 4: the watchlist + the citation self-correction surface.

// The research digest's two halves: papers tracked in the window, threads whose
// synthesis moved in the window.
export async function getTrackedSince(sinceISO: string | null): Promise<WatchlistRow[]> {
  return q<WatchlistRow>(
    `select id, title, arxiv_id, url,
            to_char(published_at, 'YYYY-MM-DD') as published_at,
            review_note, reviewed_at::text as reviewed_at,
            extraction->>'headline_claim' as headline,
            citation_count, citations_checked_at::text as citations_checked_at, signal_id
       from papers
      where review_status = 'tracked'
        and reviewed_at >= coalesce($1::date, (now() - interval '14 days')::date)
      order by reviewed_at desc`,
    [sinceISO]
  );
}

// Papers on the reviewed shelf whose ADVISORY touches name this claim/bridge code.
// A cross-link only: papers never write evidence (the 0023 invariant).
export async function getPapersForTarget(code: string, limit = 6): Promise<
  { id: string; title: string; arxiv_id: string | null; published_at: string | null; headline: string | null }[]
> {
  return q(
    `select id, title, arxiv_id, to_char(published_at, 'YYYY-MM-DD') as published_at,
            extraction->>'headline_claim' as headline
       from papers
      where triage_status = 'kept' and review_status in ('tracked', 'noted')
        and claim_touches @> array[$1]::text[]
      order by published_at desc nulls last
      limit $2`,
    [code, limit]
  );
}

// ---- Queue agent (migration 0033) -------------------------------------------
// Readers for the research console's recommend-only queue agent.

// ---- The review desk (/research/queue, migration 0082) ----------------------

export async function getSteeringNote(): Promise<string | null> {
  const row = await one<{ steering: string | null }>(`select steering from research_agent_prefs where id = true`);
  return row?.steering ?? null;
}

// ---- Weekly research roundup (lib/research/roundup.ts) ---------------------
// Add-only readers for the Friday cron's pack builder. Public columns only:
// review_note and raw_content never appear here (the roundup auto-publishes,
// so its pack must be guest-safe from the start).

export async function getResearchHealth(days = 30): Promise<ResearchHealth> {
  const interval = `${Math.max(1, Math.round(days))} days`;
  const [runAgg, papersAgg, findingsAgg, spend, issueRows, firstRun] = await Promise.all([
    one<{ completed: number; failed: number; running: number }>(
      `select count(*) filter (where status = 'completed')::int as completed,
              count(*) filter (where status = 'failed')::int as failed,
              count(*) filter (where status = 'running')::int as running
         from research_runs where day is not null and day > current_date - $1::interval`,
      [interval]
    ),
    one<{ pulled: number; kept: number; rejected: number }>(
      `select coalesce(sum(pulled_count), 0)::int as pulled,
              coalesce(sum(kept_count), 0)::int as kept,
              coalesce(sum(rejected_count), 0)::int as rejected
         from research_runs where day is not null and day > current_date - $1::interval`,
      [interval]
    ),
    // "Reviewed" here means the human decision (tracked/noted) landed within the
    // window, not that the paper was published within it (reviewed_at is the
    // only clean timestamp for when the shelf gained the row).
    one<{ reviewed: number; with_finding: number }>(
      `select count(*)::int as reviewed, count(extraction)::int as with_finding
         from papers
        where review_status in ('tracked', 'noted')
          and reviewed_at > now() - $1::interval`,
      [interval]
    ),
    one<{ usd: number }>(
      `select coalesce(sum(cost_usd), 0)::numeric as usd from ai_cost_log
        where feature = any($2) and created_at > now() - $1::interval`,
      [interval, RESEARCH_FEATURES]
    ),
    // The last 14 day-keyed runs (not a days-interval window: research may not
    // run every weekday, so a run-count window surfaces real issues even when
    // recent activity is sparse), flattened newest first, capped at 30 notes.
    q<{ day: string; note: string }>(
      `select to_char(r.day, 'YYYY-MM-DD') as day, n as note
         from (select day, notes from research_runs where day is not null
                order by day desc limit 14) r,
              unnest(r.notes) as n
        order by day desc
        limit 30`
    ),
    one<{ first: string | null }>(`select to_char(min(day), 'YYYY-MM-DD') as first from research_runs where day is not null`),
  ]);

  // Missed days: WEEKDAYS in [max(first day-keyed run, window start), today] minus
  // weekdays that have a day-keyed run row (the getScanHealth idiom: the crons
  // run weekdays only, so a quiet weekend is never a miss).
  let missedDays = 0;
  if (firstRun?.first) {
    const dayRows = await q<{ n: number }>(
      `select count(*)::int as n from research_runs
        where day is not null and day > current_date - $1::interval and extract(isodow from day) < 6`,
      [interval]
    );
    const start = new Date(`${firstRun.first}T00:00:00Z`);
    const windowStart = new Date(Date.now() - days * 86_400_000);
    const from = start > windowStart ? start : windowStart;
    let elapsedWeekdays = 0;
    for (let t = from.getTime(); t <= Date.now(); t += 86_400_000) {
      const dow = new Date(t).getUTCDay();
      if (dow !== 0 && dow !== 6) elapsedWeekdays += 1;
    }
    missedDays = Math.max(0, elapsedWeekdays - (dayRows[0]?.n ?? 0));
  }

  const kept = papersAgg?.kept ?? 0;
  const rejected = papersAgg?.rejected ?? 0;
  const reviewed = findingsAgg?.reviewed ?? 0;
  const withFinding = findingsAgg?.with_finding ?? 0;

  return {
    days,
    runs: {
      completed: runAgg?.completed ?? 0,
      failed: runAgg?.failed ?? 0,
      running: runAgg?.running ?? 0,
      missedDays,
    },
    papers: {
      pulled: papersAgg?.pulled ?? 0,
      kept,
      rejected,
      keptRate: kept + rejected > 0 ? kept / (kept + rejected) : null,
    },
    findings: {
      reviewed,
      withFinding,
      coverage: reviewed > 0 ? withFinding / reviewed : null,
    },
    spendUsd: spend?.usd ?? 0,
    issues: issueRows,
  };
}
