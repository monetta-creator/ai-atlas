'use server';

import { revalidatePath } from 'next/cache';
import * as m from '../mutations';
import { UUID_RE, requireAdmin } from './shared';

// Preprint's admin actions. Nothing here gates publishing.

export async function markPaperAction(paperId: string, mark: 'saved' | 'hidden' | null): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (!UUID_RE.test(paperId) || ![null, 'saved', 'hidden'].includes(mark)) return { ok: false };
  await m.setPaperMark(paperId, mark);
  revalidatePath('/', 'layout');
  return { ok: true };
}

// "More of this, less of that", in the reader's own words. The daily picker
// reads it (lib/research/preprint/run.ts).
export async function saveBriefSteeringAction(text: string): Promise<{ ok: boolean }> {
  await requireAdmin();
  await m.saveSteeringNote(String(text ?? '').trim().slice(0, 1000) || null);
  revalidatePath('/research/settings');
  return { ok: true };
}
