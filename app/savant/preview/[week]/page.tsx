import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { adminGate } from '@/lib/admin-gate';
import SavantView from '@/components/savant/SavantView';
import { SAVANT_STORY_FIXTURE } from '@/lib/savant/story-fixture';
import type { SavedSavantIssue } from '@/lib/savant/types';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Savant preview · The AI Atlas', robots: { index: false, follow: false } };

// Dev-only preview of the Savant 2 web story (2026-12-06), for the visual
// test (scripts/shoot-savant.mjs) and for reading a draft before it saves.
// /savant/preview/fixture renders the invented fixture in
// lib/savant/story-fixture.ts; /savant/preview/<YYYY-MM-DD> reads
// private/savant/preview/<week>.json (a SavedSavantIssue written by a local
// run). Never served in production.
export default async function SavantPreviewPage({ params }: { params: Promise<{ week: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { week } = await params;
  const gate = await adminGate(`/savant/preview/${week}`, 'Savant preview');
  if (gate) return gate;

  let saved: SavedSavantIssue | null = null;
  if (week === 'fixture') saved = SAVANT_STORY_FIXTURE;
  else if (/^\d{4}-\d{2}-\d{2}$/.test(week)) {
    try {
      saved = JSON.parse(await readFile(join(process.cwd(), 'private', 'savant', 'preview', `${week}.json`), 'utf8')) as SavedSavantIssue;
    } catch {
      saved = null;
    }
  }
  if (!saved) notFound();

  return (
    <section className="wrap wrap--reading" style={{ paddingTop: 'var(--space-6)', paddingBottom: 100 }}>
      <SavantView saved={saved} admin />
    </section>
  );
}
