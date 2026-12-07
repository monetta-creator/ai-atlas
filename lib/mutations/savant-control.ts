import { exec } from '../db';
import type { SavantSteer, SavantTask } from '../savant/control';

// Writers for the Savant control panel (/savant/desk, 2026-12-06). The
// guarded actions in lib/actions/savant-control.ts validate every value
// (resolveModels / resolveSteer, the budget clamp) before calling these.

export interface SavantControlPatch {
  models?: Record<SavantTask, string>;
  steer?: SavantSteer;
  budget_usd?: number;
  enabled?: boolean;
  email_enabled?: boolean;
  editor_name?: string;
}

export async function saveSavantControl(patch: SavantControlPatch): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [];
  const push = (sql: string, v: unknown) => { vals.push(v); sets.push(sql.replace('$?', `$${vals.length}`)); };
  if (patch.models !== undefined) push('models = $?::jsonb', JSON.stringify(patch.models));
  if (patch.steer !== undefined) push('steer = $?::jsonb', JSON.stringify(patch.steer));
  if (patch.budget_usd !== undefined) push('budget_usd = $?', patch.budget_usd);
  if (patch.enabled !== undefined) push('enabled = $?', patch.enabled);
  if (patch.email_enabled !== undefined) push('email_enabled = $?', patch.email_enabled);
  if (patch.editor_name !== undefined) push('editor_name = $?', patch.editor_name);
  if (!sets.length) return;
  await exec(`update savant_prefs set ${sets.join(', ')} where id = true`, vals);
}

// Withdraw a hypothesis without a verdict (a duplicate, or one no evidence
// can reach): status 'retired' (mig 0089), the note kept as its verdict.
export async function retireHypothesis(id: string, note: string): Promise<void> {
  await exec(`update savant_hypotheses set status = 'retired', verdict = $2 where id = $1::uuid and status = 'open'`, [id, note]);
}
