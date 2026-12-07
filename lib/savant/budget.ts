import { one } from '../db';

// Savant's model-spend guard, per ISSUE WEEK rather than per day: sums
// ai_cost_log rows for the savant_* features stamped with the week
// (metadata.week_end) against the cap. Since Savant 2 (2026-12-06) the cap is
// savant_prefs.budget_usd (set on the control panel, default 15);
// SAVANT_WEEKLY_BUDGET_USD only applies when the prefs row has none. Past the
// cap the notebook skips its model note and the Friday legs fall back to
// deterministic renderings, recorded in the issue's diagnostics.

export const SAVANT_FEATURES = [
  'savant_plan', 'savant_note', 'savant_lead', 'savant_sections', 'savant_editor', 'savant_revise', 'savant_teaser',
  'savant_figures', 'savant_research', 'savant_write', 'savant_briefs', 'savant_readings',
];

export function savantCapUsd(prefsCap?: number | null): number {
  if (typeof prefsCap === 'number' && Number.isFinite(prefsCap) && prefsCap > 0) return prefsCap;
  const n = Number(process.env.SAVANT_WEEKLY_BUDGET_USD || 15);
  return Number.isFinite(n) && n > 0 ? n : 15;
}

export async function savantSpent(weekEnd: string): Promise<number> {
  const row = await one<{ spent: number }>(
    `select coalesce(sum(cost_usd), 0)::float as spent
       from ai_cost_log
      where feature = any($1) and metadata->>'week_end' = $2`,
    [SAVANT_FEATURES, weekEnd]
  );
  return row?.spent ?? 0;
}

export async function checkSavantBudget(weekEnd: string, prefsCap?: number | null): Promise<{ ok: boolean; spentUsd: number; capUsd: number }> {
  const capUsd = savantCapUsd(prefsCap ?? (await one<{ budget_usd: number }>(`select budget_usd::float as budget_usd from savant_prefs where id = true`).catch(() => null))?.budget_usd);
  const spentUsd = await savantSpent(weekEnd);
  return { ok: spentUsd < capUsd, spentUsd, capUsd };
}
