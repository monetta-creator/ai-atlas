import { q, one } from '../db';
import { featureTask, MODEL_CHOICES, TASKS, type Rates, type SavantTask } from '../savant/control';
import type { LegDiagnostic } from '../savant/story-types';

// Reads for the Savant control panel (/savant/desk, 2026-12-06): the rate
// cards behind the live cost projection, what each task actually cost in
// recent issue weeks, the latest issue's leg diagnostics, and the
// hypothesis ledger with its horizons. Admin page only.

// The latest effective rate card per model (ai_rate_cards keeps history:
// a re-priced model has several rows, and the newest one that is already in
// effect is the price).
export async function getControlRates(): Promise<Rates> {
  const ids = [...new Set([...MODEL_CHOICES.map((m) => m.id)])];
  const rows = await q<{ model: string; input: number; output: number; cache_read: number | null }>(
    `select distinct on (model) model, input_per_mtok::float as input, output_per_mtok::float as output,
            cache_read_per_mtok::float as cache_read
       from ai_rate_cards
      where model = any($1) and effective_date <= now()
      order by model, effective_date desc`,
    [ids]
  );
  const out: Rates = {};
  for (const r of rows) out[r.model] = { input: Number(r.input), output: Number(r.output), cacheRead: Number(r.cache_read ?? r.input) };
  return out;
}

export type TaskCosts = Record<SavantTask | 'other', number>;
export interface WeekCost { week: string; byTask: TaskCosts; total: number }

const emptyCosts = (): TaskCosts => {
  const o = { other: 0 } as TaskCosts;
  for (const t of TASKS) o[t.key] = 0;
  return o;
};

// What each task cost per issue week, newest first, for the weeks that spent
// anything. Features map to tasks through control.ts (savant_lead counts as
// research and savant_sections as briefs for the issues before Savant 2);
// a feature no task claims (the old figures leg) lands in `other`.
export async function getTaskCostHistory(weeks = 8): Promise<WeekCost[]> {
  const rows = await q<{ week: string; feature: string; usd: number }>(
    `select metadata->>'week_end' as week, feature, sum(cost_usd)::float as usd
       from ai_cost_log
      where feature like 'savant\\_%' and metadata->>'week_end' ~ '^\\d{4}-\\d{2}-\\d{2}$'
      group by 1, 2`
  );
  const byWeek = new Map<string, WeekCost>();
  for (const r of rows) {
    const w = byWeek.get(r.week) ?? { week: r.week, byTask: emptyCosts(), total: 0 };
    const task = featureTask(r.feature) ?? 'other';
    w.byTask[task] += Number(r.usd) || 0;
    w.total += Number(r.usd) || 0;
    byWeek.set(r.week, w);
  }
  return [...byWeek.values()].filter((w) => w.total > 0).sort((a, b) => (a.week < b.week ? 1 : -1)).slice(0, Math.max(1, Math.min(26, weeks)));
}

// Average cost per task over the weeks that ran it (a task that did not run
// in a week, such as the editor before it was fixed, does not drag the mean).
export function averageByTask(history: WeekCost[]): Partial<Record<SavantTask, number>> {
  const out: Partial<Record<SavantTask, number>> = {};
  for (const t of TASKS) {
    const vals = history.map((w) => w.byTask[t.key]).filter((v) => v > 0);
    if (vals.length) out[t.key] = vals.reduce((s, v) => s + v, 0) / vals.length;
  }
  return out;
}

export interface LatestDiagnostics {
  week: string;
  title: string;
  diagnostics: LegDiagnostic[] | null;
}

export async function getLatestDiagnostics(): Promise<LatestDiagnostics | null> {
  const row = await one<{ week: string; title: string; diagnostics: unknown }>(
    `select scope_to::text as week, title, narrative->'diagnostics' as diagnostics
       from generated_reports where kind = 'savant' order by scope_to desc limit 1`
  );
  if (!row) return null;
  const list = Array.isArray(row.diagnostics)
    ? (row.diagnostics as Record<string, unknown>[]).filter((d) => d && typeof d.leg === 'string').map((d): LegDiagnostic => ({
        leg: String(d.leg),
        status: d.status === 'fallback' || d.status === 'skipped' || d.status === 'error' ? d.status : 'ok',
        model: typeof d.model === 'string' ? d.model : undefined,
        ms: typeof d.ms === 'number' ? d.ms : undefined,
        note: typeof d.note === 'string' ? d.note : undefined,
      }))
    : null;
  return { week: row.week, title: row.title, diagnostics: list };
}

export interface LedgerRow {
  id: string;
  statement: string;
  posed_week: string;
  horizon_week: string | null;
  status: string;
  updates: number;
  latest: string | null;      // the latest reading's direction
}

export async function getLedger(): Promise<{ open: LedgerRow[]; closed: number; retired: number }> {
  const rows = await q<{ id: string; statement: string; posed_week: string; horizon_week: string | null; status: string; updates: number; latest: string | null }>(
    `select id::text as id, statement, posed_week::text as posed_week, horizon_week::text as horizon_week, status,
            jsonb_array_length(updates)::int as updates,
            (updates -> (jsonb_array_length(updates) - 1)) ->> 'direction' as latest
       from savant_hypotheses
      order by posed_week desc, created_at desc
      limit 200`
  );
  return {
    open: rows.filter((r) => r.status === 'open'),
    closed: rows.filter((r) => r.status === 'closed').length,
    retired: rows.filter((r) => r.status === 'retired').length,
  };
}
