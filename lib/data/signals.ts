import { q, one } from '../db';
import type {
  Direction, Domain, ConfidenceLabel,
  Signal, SignalTouch, SignalLens, Significance, SignalsPageResult,
  DedupeRecommendation,
  } from '../types';

// ---- Signal Board ----------------------------------------------------------
// The public feed IS the share view: guests/public see published signals only;
// the author also sees drafts. Filters (since/lenses/significance) are accepted at
// the data layer from the start so the future digest job can reuse this read.

interface SignalQuery {
  admin?: boolean;             // the author sees drafts too
  publishedOnly?: boolean;     // force published-only regardless of admin (digests)
  since?: string;              // ISO timestamp — published_at >= since
  until?: string;              // 'YYYY-MM-DD' — published_at < until::date + 1 (inclusive end-day)
  lenses?: SignalLens[];       // array-overlap filter
  significance?: Significance[];
}

// `s.lenses::text[]` — node-pg has no parser for the custom signal_lens_t[] OID, so we
// cast to text[] (a well-known OID) to guarantee a JS string[] reaches the app.
export const SIGNAL_COLUMNS = `
  s.id, s.title, s.summary, s.significance, s.evidence_type,
  s.lenses::text[] as lenses, s.claim_touches,
  s.source_id, s.published_at, s.is_published, s.archived_at, s.origin, s.created_at, s.updated_at,
  src.title as source_title, src.url as source_url,
  (select jsonb_object_agg(t.k, t.v->>'direction')
     from jsonb_each(coalesce(s.touch_details, '{}'::jsonb)) as t(k, v)) as touch_dirs`;
// touch_dirs: each touched code's direction only (supports / contradicts /
// neutral). A touch's direction is public; the model's per-touch reason in
// touch_details is admin-only and never leaves through this column.

export async function getSignals(opts: SignalQuery = {}): Promise<Signal[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  const publishedOnly = opts.publishedOnly || !opts.admin;
  if (publishedOnly) where.push('s.is_published = true');
  if (opts.since) {
    params.push(opts.since);
    where.push(`s.published_at >= $${params.length}::timestamptz`);
  }
  if (opts.until) {
    params.push(opts.until);
    // Half-open upper bound: published_at is timestamptz but `until` is a YYYY-MM-DD day,
    // so `< until::date + 1` keeps the whole end day in range (a plain `<= until` would
    // drop everything published after 00:00 on that day).
    where.push(`s.published_at < ($${params.length}::date + 1)`);
  }
  if (opts.lenses && opts.lenses.length) {
    params.push(opts.lenses);
    where.push(`s.lenses && $${params.length}::signal_lens_t[]`);
  }
  if (opts.significance && opts.significance.length) {
    params.push(opts.significance);
    where.push(`s.significance = any($${params.length}::significance_t[])`);
  }
  const clause = where.length ? `where ${where.join(' and ')}` : '';
  return q<Signal>(
    `select ${SIGNAL_COLUMNS}
       from signals s
       left join sources src on src.id = s.source_id
       ${clause}
      order by s.published_at desc, s.created_at desc`,
    params
  );
}

interface SignalPageQuery {
  admin?: boolean;                                      // server-set; drafts visible only when true
  status?: 'published' | 'unpublished' | 'archived';   // honored only when admin
  lenses?: SignalLens[];
  significance?: Significance[];
  search?: string;
  page?: number;
  pageSize?: number;
}

// Paginated/searchable feed read for the Signal Board (admin board + guest feed). Built
// param-safely like getCandidateArchive. The published/draft gate is enforced HERE: a
// non-admin caller is forced to published-only regardless of `status`. Separate from
// getSignals (which the digest still uses) so that caller's Signal[] return is untouched.
export async function getSignalsPage(opts: SignalPageQuery): Promise<SignalsPageResult> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (!opts.admin) {
    where.push('s.is_published = true');                 // guest floor — drafts never leak
  } else if (opts.status === 'published') {
    where.push('s.is_published = true');
  } else if (opts.status === 'archived') {
    where.push('s.is_published = false');
    where.push('s.archived_at is not null');             // set-aside drafts
  } else if (opts.status === 'unpublished') {
    where.push('s.is_published = false');
    where.push('s.archived_at is null');                 // ACTIVE drafts only (archived excluded)
  }
  if (opts.lenses && opts.lenses.length) {
    params.push(opts.lenses);
    where.push(`s.lenses && $${params.length}::signal_lens_t[]`);
  }
  if (opts.significance && opts.significance.length) {
    params.push(opts.significance);
    where.push(`s.significance = any($${params.length}::significance_t[])`);
  }
  if (opts.search) {
    // Escape LIKE metacharacters, then parameterize (mirrors getCandidateArchive).
    const term = `%${opts.search.replace(/[%_\\]/g, (ch) => '\\' + ch)}%`;
    params.push(term);
    where.push(`(s.title ilike $${params.length} or s.summary ilike $${params.length})`);
  }
  const clause = where.length ? `where ${where.join(' and ')}` : '';
  const pageSize = Math.min(Math.max(opts.pageSize ?? 12, 1), 50);
  const page = Math.max(opts.page ?? 1, 1);

  const [rows, totalRow] = await Promise.all([
    q<Signal>(
      `select ${SIGNAL_COLUMNS}
         from signals s
         left join sources src on src.id = s.source_id
         ${clause}
        order by s.published_at desc, s.created_at desc
        limit $${params.length + 1} offset $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize]
    ),
    one<{ n: number }>(`select count(*)::int as n from signals s ${clause}`, params),
  ]);
  return { rows, total: totalRow?.n ?? 0, page, pageSize };
}

// Enumerate ALL unpublished drafts (the input to the draft-queue dedupe scan): pipeline
// drafts AND manual ones, across every run. The source outlet is joined in for the prompt.
export async function getAllDraftSignals(): Promise<{
  id: string; title: string; summary: string | null; source_domain: string | null;
}[]> {
  return q<{ id: string; title: string; summary: string | null; source_domain: string | null }>(
    `select s.id, s.title, s.summary, src.outlet as source_domain
       from signals s
       left join sources src on src.id = s.source_id
      where s.is_published = false and s.archived_at is null
      order by s.created_at desc`,
    []
  );
}

// Ids of the active drafts (unpublished, not archived) — used to reconcile a persisted dedupe
// scan against reality on read (drafts merged/discarded/published/archived since the scan drop).
export async function getActiveDraftIds(): Promise<string[]> {
  const rows = await q<{ id: string }>(
    `select id from signals where is_published = false and archived_at is null`,
    []
  );
  return rows.map((r) => r.id);
}

// The persisted board-level dedupe scan (singleton), or null if none.
export async function getDedupeScan(): Promise<DedupeRecommendation | null> {
  const row = await one<{ recommendation: DedupeRecommendation }>(
    `select recommendation from dedupe_scan where id = true`
  );
  return row?.recommendation ?? null;
}

// Drop groups whose canonical is gone or that have no surviving duplicate, so a persisted scan
// never shows a draft that was since merged/discarded/published/archived. Pure (no DB).
export function reconcileDedupeScan(
  rec: DedupeRecommendation | null, activeIds: Set<string>
): DedupeRecommendation | null {
  if (!rec) return null;
  const groups = rec.groups
    .map((g) => ({ ...g, duplicates: g.duplicates.filter((m) => activeIds.has(m.signal_id)) }))
    .filter((g) => activeIds.has(g.canonical.signal_id) && g.duplicates.length > 0);
  return groups.length ? { ...rec, groups } : null;
}

// Resolve a signal's claim_touches codes back to the claims/bridge-claims they name,
// preserving the author's order and folding in each touch's direction/reason from
// touch_details. A code that no longer resolves is dropped for guests; for the admin
// it surfaces as an `unresolved` marker (the drift guard). confidence_label and the
// model's reason are personal-layer — nulled for guests, like everywhere else.
// Falsification tests keyed by claim/bridge code, for enriching AI prompts that already
// hold the resolved touches (SignalTouch carries the statement but not the test).
export async function getTestsByCodes(codes: string[]): Promise<Record<string, string | null>> {
  if (!codes || !codes.length) return {};
  const rows = await q<{ code: string; test: string | null }>(
    `select code, test from claims where code = any($1)
     union all
     select code, test from bridge_claims where code = any($1)`,
    [codes]
  );
  return Object.fromEntries(rows.map((r) => [r.code, r.test]));
}

async function resolveTouches(
  codes: string[],
  touchDetails: Record<string, { direction?: Direction; reason?: string }> | null | undefined,
  personal: boolean
): Promise<SignalTouch[]> {
  if (!codes || !codes.length) return [];
  const rows = await q<{
    code: string; type: 'claim' | 'bridge_claim';
    statement: string; domain: Domain | null; confidence_label: ConfidenceLabel;
  }>(
    `select code, 'claim'::text as type, statement, domain::text as domain, confidence_label
       from claims where code = any($1)
     union all
     select code, 'bridge_claim'::text as type, statement, domain_from::text as domain, confidence_label
       from bridge_claims where code = any($1)`,
    [codes]
  );
  // Safe to key on bare code: claim and bridge-claim code namespaces are disjoint by
  // construction (bridges are B1..Bn, claims are numeric / frames Fn), so the UNION
  // never produces two rows with the same code.
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const details = touchDetails ?? {};
  return codes
    .map((code): SignalTouch | null => {
      const r = byCode.get(code);
      const d = details[code];
      if (!r) {
        // Drift: the code no longer names a live claim/bridge. Admins see it flagged so
        // they can fix the signal; guests never see a broken link.
        return personal
          ? {
              code, type: 'claim', statement: 'This code no longer resolves to a claim or bridge-claim.',
              domain: null, confidence_label: null, href: '#',
              direction: d?.direction ?? null, reason: null, unresolved: true,
            }
          : null;
      }
      return {
        code: r.code,
        type: r.type,
        statement: r.statement,
        domain: r.domain,
        confidence_label: personal ? r.confidence_label : null,
        href: r.type === 'bridge_claim' ? `/bridge/${r.code}` : `/claim/${encodeURIComponent(r.code)}`,
        direction: d?.direction ?? null,
        reason: personal ? (d?.reason ?? null) : null,
      };
    })
    .filter((t): t is SignalTouch => t !== null);
}

export async function getSignal(
  id: string, personal: boolean
): Promise<{ signal: Signal; touches: SignalTouch[] } | null> {
  const signal = await one<Signal>(
    // brief/counterpoint (cached AI analysis, migration 0022) are read here only — kept off
    // SIGNAL_COLUMNS so the feed/digest payloads stay lean. They are public (no personal layer).
    `select ${SIGNAL_COLUMNS}, s.touch_details, s.brief, s.counterpoint, s.drafted_by
       from signals s
       left join sources src on src.id = s.source_id
      where s.id = $1`,
    [id]
  );
  if (!signal) return null;
  const touches = await resolveTouches(signal.claim_touches, signal.touch_details, personal);
  // touch_details (the model's reasons) and drafted_by (the A/B stamp, 0042)
  // are personal-layer — keep them off the wire for guests.
  if (!personal) {
    signal.touch_details = undefined;
    signal.drafted_by = undefined;
  }
  return { signal, touches };
}

// ---- Home widget read (the "latest-signals" widget, migration 0045) -------
// Guest-safe by construction: published only, and only the columns a public
// card needs (title aliased to headline, no summary/source/touches).
export async function getRecentSignals(limit = 3): Promise<{
  id: string; headline: string; lenses: string[]; significance: string; published_on: string;
}[]> {
  return q(
    `select id, title as headline, lenses::text[] as lenses, significance::text as significance,
            to_char(published_at, 'YYYY-MM-DD') as published_on
       from signals
      where is_published = true
      order by published_at desc
      limit $1`,
    [limit]
  );
}

// Reverse lookup: every signal whose claim_touches names this code (GIN-backed). Drafts
// are admin-only; guests see published signals. Powers the claim/bridge "Related signals"
// cross-link to the Signal Board.
export async function getSignalsTouchingClaim(code: string, personal: boolean): Promise<Signal[]> {
  const where = ['s.claim_touches @> array[$1]::text[]'];
  if (!personal) where.push('s.is_published = true');
  return q<Signal>(
    `select ${SIGNAL_COLUMNS}
       from signals s
       left join sources src on src.id = s.source_id
      where ${where.join(' and ')}
      order by s.published_at desc, s.created_at desc`,
    [code]
  );
}

// "In context": other signals that touch any of the SAME claim/bridge codes as this one,
// so a development on the detail page reads as part of an ongoing story. GIN array-overlap
// (`&&`) on claim_touches, self excluded, gated to published for guests (like everywhere).
// Returns [] when the signal touches nothing.
export async function getRelatedSignals(
  signalId: string, codes: string[], personal: boolean
): Promise<Signal[]> {
  if (!codes || !codes.length) return [];
  const where = ['s.id <> $1', 's.claim_touches && $2::text[]'];
  if (!personal) where.push('s.is_published = true');
  return q<Signal>(
    `select ${SIGNAL_COLUMNS}
       from signals s
       left join sources src on src.id = s.source_id
      where ${where.join(' and ')}
      order by s.published_at desc, s.created_at desc`,
    [signalId, codes]
  );
}

// ---- Draft review sprint (0055) --------------------------------------------
// Every ACTIVE draft with its touch details, high significance first, newest
// first, so the one-at-a-time review works the most consequential drafts
// before the queue's long tail. Admin-only by construction (the caller gates).
// `batch` (mig 0076) splits the live queue from the history-canon backfill
// drafts, a separate batch Kevin reviews on purpose: 'live' (the default)
// excludes origin 'backfill'; 'backfill' shows only that origin, oldest
// article first (published_at ascending), since the review reads like
// history rather than triaging the newest thing first.
export async function getSprintDrafts(limit = 500, batch: 'live' | 'backfill' = 'live'): Promise<Signal[]> {
  if (batch === 'backfill') {
    return q<Signal>(
      `select ${SIGNAL_COLUMNS}, s.touch_details, s.drafted_by
         from signals s
         left join sources src on src.id = s.source_id
        where s.is_published = false and s.archived_at is null and s.origin = 'backfill'
        order by s.published_at asc, s.created_at asc
        limit $1`,
      [Math.max(1, Math.min(2000, limit))]
    );
  }
  return q<Signal>(
    `select ${SIGNAL_COLUMNS}, s.touch_details, s.drafted_by
       from signals s
       left join sources src on src.id = s.source_id
      where s.is_published = false and s.archived_at is null and s.origin <> 'backfill'
      order by case s.significance when 'high' then 0 when 'medium' then 1 else 2 end,
               s.created_at desc
      limit $1`,
    [Math.max(1, Math.min(2000, limit))]
  );
}

// Count of active backfill drafts, for the batch-switch chip's badge.
export async function getBackfillDraftCount(): Promise<number> {
  const row = await one<{ n: number }>(
    `select count(*)::int as n from signals where is_published = false and archived_at is null and origin = 'backfill'`
  );
  return row?.n ?? 0;
}

export interface DraftBacklogStats {
  active: number;
  archived: number;
  noTouches: number;      // active drafts touching no claim
  low: number;            // active low-significance drafts
  stale: number;          // active drafts older than staleDays
  staleDays: number;
  high: number;
  medium: number;
  dueForPromotion: number; // eligible under the policy right now
  autoPublished30d: number;
}

// The backlog bar's counts: what each judgment-free cut would archive, and how
// many drafts the promotion policy would publish on its next sweep. Every
// filter excludes origin 'backfill' (mig 0076): the bulk cuts and the
// promotion policy both skip those rows (a separate batch Kevin reviews on
// purpose), so this bar's counts describe the live queue only.
export async function getDraftBacklogStats(policy: {
  afterHours: number; from: string;
}, staleDays = 45): Promise<DraftBacklogStats> {
  const row = await one<Omit<DraftBacklogStats, 'staleDays'>>(
    `select
       count(*) filter (where not is_published and archived_at is null and origin <> 'backfill')::int as active,
       count(*) filter (where not is_published and archived_at is not null and origin <> 'backfill')::int as archived,
       count(*) filter (where not is_published and archived_at is null and origin <> 'backfill'
                          and coalesce(array_length(claim_touches,1),0) = 0)::int as "noTouches",
       count(*) filter (where not is_published and archived_at is null and origin <> 'backfill' and significance = 'low')::int as low,
       count(*) filter (where not is_published and archived_at is null and origin <> 'backfill'
                          and created_at < now() - ($1::int * interval '1 day'))::int as stale,
       count(*) filter (where not is_published and archived_at is null and origin <> 'backfill' and significance = 'high')::int as high,
       count(*) filter (where not is_published and archived_at is null and origin <> 'backfill' and significance = 'medium')::int as medium,
       count(*) filter (where not is_published and archived_at is null and origin = 'pipeline'
                          and significance = 'high' and coalesce(array_length(claim_touches,1),0) >= 1
                          and created_at >= $2::timestamptz
                          and created_at < now() - ($3::int * interval '1 hour'))::int as "dueForPromotion",
       count(*) filter (where auto_published_at > now() - interval '30 days')::int as "autoPublished30d"
     from signals`,
    [staleDays, policy.from, policy.afterHours]
  );
  return {
    active: row?.active ?? 0, archived: row?.archived ?? 0, noTouches: row?.noTouches ?? 0,
    low: row?.low ?? 0, stale: row?.stale ?? 0, high: row?.high ?? 0, medium: row?.medium ?? 0,
    dueForPromotion: row?.dueForPromotion ?? 0, autoPublished30d: row?.autoPublished30d ?? 0,
    staleDays,
  };
}

