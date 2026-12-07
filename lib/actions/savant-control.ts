'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, UUID_RE } from './shared';
import { saveSavantControl, retireHypothesis } from '../mutations/savant-control';
import { resolveModels, resolveSteer } from '../savant/control';

// The Savant control panel's actions (/savant/desk, 2026-12-06). Typed
// arguments from client components, so each returns a result instead of
// redirecting. Every value is re-validated here: models through
// resolveModels (an id not offered for a task falls back to its default),
// steering through resolveSteer (advisory controls, each clamped), the
// weekly budget clamped to 1..100 USD.

export type ControlResult = { ok: true } | { ok: false; error: string };

const noDash = (s: string) => s.replace(/\s*[—–]\s*/g, ', ');

export async function saveSavantControlAction(input: {
  models: Record<string, string>;
  steer: unknown;
  budgetUsd: number;
  editorName: string;
}): Promise<ControlResult> {
  await requireAdmin();
  const budget = Number(input.budgetUsd);
  if (!Number.isFinite(budget)) return { ok: false, error: 'The weekly budget must be a number.' };
  const editorName = noDash(String(input.editorName ?? '').trim()).slice(0, 60) || 'the Desk Editor';
  const steer = resolveSteer(input.steer);
  await saveSavantControl({
    models: resolveModels(input.models),
    steer: { ...steer, audienceNote: noDash(steer.audienceNote), targetHint: steer.targetHint ? noDash(steer.targetHint) : null },
    budget_usd: Math.round(Math.min(100, Math.max(1, budget)) * 100) / 100,
    editor_name: editorName,
  });
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function setSavantSwitchAction(key: 'enabled' | 'email', value: boolean): Promise<ControlResult> {
  await requireAdmin();
  if (key !== 'enabled' && key !== 'email') return { ok: false, error: 'Unknown switch.' };
  await saveSavantControl(key === 'enabled' ? { enabled: Boolean(value) } : { email_enabled: Boolean(value) });
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function retireHypothesisAction(id: string, note: string): Promise<ControlResult> {
  await requireAdmin();
  if (!UUID_RE.test(String(id))) return { ok: false, error: 'Invalid hypothesis id.' };
  const why = noDash(String(note ?? '').trim()).slice(0, 300) || 'Retired from the control panel.';
  await retireHypothesis(id, why);
  revalidatePath('/', 'layout');
  return { ok: true };
}
