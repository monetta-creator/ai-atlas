'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as m from '../mutations';
import { getSource, getCandidate, getCandidateBySourceId, getSignal, getPaper, getThreadBySlug, getResearchRun } from '../data';
import { triageChunk } from '../pipeline/triage';
import { domainOf, FetchFailure } from '../pipeline/web';
import { parseArxivRef, fetchArxivByIds } from '../research/arxiv';
import { hydratePaper, analyzePaper, promotableText } from '../research/analysis';
import { updateThreadSynthesis } from '../research/synthesis';
import { getOrCreateTodayResearchRun, claimResearchRun, advanceResearchRun } from '../research/engine';
import type { TriageStatus, ThreadStatus, ResearchProgress } from '../types';
import { UUID_RE, requireAdmin, str } from './shared';

// The research library's admin actions: add a paper, write its finding,
// promote it to a signal, and run the daily engine by hand. Choosing what is
// published is not here: the engine does it (lib/research/preprint).

// Manual "Add paper" — the staleness-gap door (and the non-arXiv door: NBER, SSRN,
// lab reports). An arXiv ref auto-fills from the API; anything else needs url+title.
// Enters as 'kept': searchable at once, never picked for the brief.
export async function addPaperAction(formData: FormData) {
  await requireAdmin();
  const ref = str(formData, 'ref');
  const url = str(formData, 'url');
  const title = str(formData, 'title');
  const abstract = str(formData, 'abstract');

  if (ref) {
    const arxivId = parseArxivRef(ref);
    if (!arxivId) throw new Error('Could not parse an arXiv id from that link. For non-arXiv papers, use the URL + title fields.');
    const [entry] = await fetchArxivByIds([arxivId]);
    if (!entry) throw new Error(`arXiv returned no metadata for ${arxivId}.`);
    await m.createManualPaper({
      arxiv_id: entry.arxiv_id,
      url: entry.url,
      title: entry.title,
      abstract: entry.abstract,
      authors: entry.authors,
      categories: entry.categories,
      comments: entry.comment,
      published_at: entry.published || null,
      arxiv_version: entry.version,
      arxiv_updated: entry.updated || null,
    });
  } else {
    if (!url || !/^https?:\/\//i.test(url)) throw new Error('A valid http(s) URL is required.');
    if (!title) throw new Error('A title is required for a non-arXiv paper.');
    await m.createManualPaper({ url, title, abstract: abstract || null });
  }
  revalidatePath('/research');
  redirect('/research');
}

// ---- Research phase 2: per-paper analysis, links, promotion -----------------

// Stage 1: fetch + cache the paper's full text in its OWN invocation (full 60s budget
// for the HTML/PDF/reader paths). Failures come back as data; `terminal` tells the
// client a retry cannot succeed.
export async function hydratePaperAction(paperId: string): Promise<{
  ok: boolean; skipped?: boolean; via?: string; error?: string; terminal?: boolean;
}> {
  await requireAdmin();
  if (!UUID_RE.test(paperId)) throw new Error('Bad paper id.');
  try {
    const r = await hydratePaper(paperId);
    return { ok: true, skipped: r.skipped, via: r.via };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'fetch error';
    const terminal = e instanceof FetchFailure ? e.terminal : false;
    return { ok: false, error: msg, terminal };
  }
}

// Stage 2: the model leg (reads the cached text). Returns failures as data so the
// client sees the real message (thrown server-action errors are redacted in prod).
export async function analyzePaperAction(paperId: string): Promise<{
  ok: boolean; error?: string; status?: number; terminal?: boolean;
  headline?: string; touches?: number; proposedRigor?: number;
}> {
  await requireAdmin();
  if (!UUID_RE.test(paperId)) throw new Error('Bad paper id.');
  try {
    const r = await analyzePaper(paperId);
    revalidatePath('/research');
    return {
      ok: true,
      headline: r.extraction.headline_claim,
      touches: r.claim_touches.length,
      proposedRigor: r.extraction.proposed_rigor,
    };
  } catch (e) {
    const status = (e as { status?: number } | null)?.status;
    const msg = e instanceof Error ? e.message : 'analysis error';
    const terminal = status === 400 || status === 413;
    return { ok: false, error: msg, status, terminal };
  }
}

// Promote a paper to the Signal Board through the SAME pre-approved-candidate path as
// a manual source (triage can still reject; the admin can override; analysis drafts;
// a human publishes). Promotion is ADDITIVE: the paper stays in the research library
// and papers.signal_id links the two.
export async function preparePaperPromotionAction(paperId: string): Promise<{
  status: 'exists' | 'ready';
  signalId?: string;
  candidateId?: string;
  runId?: string;
  triage_status?: TriageStatus;
  reason?: string;
}> {
  await requireAdmin();
  if (!UUID_RE.test(paperId)) throw new Error('Bad paper id.');
  const paper = await getPaper(paperId);
  if (!paper) throw new Error('Paper not found.');
  if (paper.signal_id) return { status: 'exists', signalId: paper.signal_id };

  const text = promotableText(paper);
  if (text.length < 200) {
    throw new Error('No usable text to analyze: run Analyze (fetch full text) first.');
  }

  // Reuse the paper's curated source when it has one; otherwise ensure a bare source
  // row (the admin sets its reliability prior later, same as pipeline drafts).
  let sourceId = paper.source_id;
  if (!sourceId) {
    sourceId = await m.ensureSource({
      url: paper.url,
      title: paper.title,
      outlet: paper.arxiv_id ? 'arxiv.org' : domainOf(paper.url) || null,
    });
    await m.setPaperSource(paperId, sourceId);
  }

  // Resume an in-flight candidate from a prior attempt rather than creating a second run.
  let candidate = await getCandidateBySourceId(sourceId);
  let runId: string;
  if (candidate && !candidate.signal_id) {
    runId = candidate.run_id;
  } else if (candidate?.signal_id) {
    // A prior promotion already drafted a signal from this source — link and reuse it.
    await m.setPaperSignal(paperId, candidate.signal_id);
    return { status: 'exists', signalId: candidate.signal_id };
  } else {
    runId = await m.createRun('source');
    const candidateId = await m.createSourceCandidate({
      runId,
      sourceId,
      url: paper.url,
      headline: paper.title,
      source_domain: paper.arxiv_id ? 'arxiv.org' : domainOf(paper.url) || null,
      lens: 'capability', // seed only — analysis sets the real lenses
      published_date: paper.published_at,
      raw_content: text,
    });
    candidate = await getCandidate(candidateId);
  }

  await triageChunk(runId); // no-op for an already-decided (resumed) candidate
  candidate = await getCandidate(candidate!.id);
  if (!candidate) throw new Error('Candidate not found after triage.');
  await m.recomputeRunCounts(runId);
  revalidatePath('/pipeline');

  return {
    status: 'ready',
    candidateId: candidate.id,
    runId,
    triage_status: candidate.triage_status,
    reason: candidate.triage_reason ?? undefined,
  };
}

// After the client's analyze step drafts the signal, record the paper<->signal link.
export async function linkPaperToSignalAction(paperId: string, signalId: string): Promise<void> {
  await requireAdmin();
  if (!UUID_RE.test(paperId) || !UUID_RE.test(signalId)) throw new Error('Bad id.');
  const sig = await getSignal(signalId, true);
  if (!sig) throw new Error('Signal not found.');
  await m.setPaperSignal(paperId, signalId);
  revalidatePath('/research');
}

// Source page -> research library (independent of "Turn into signal"; the same source
// can go through both). Reuses the curated text and seeds rigor from the reliability
// prior. Dedup returns the existing paper (backfilling its source link).
export async function sendSourceToResearchAction(sourceId: string): Promise<{ paperId: string; existed: boolean }> {
  await requireAdmin();
  if (!UUID_RE.test(sourceId)) throw new Error('Bad source id.');
  const data = await getSource(sourceId);
  if (!data) throw new Error('Source not found.');
  const src = data.source;
  const url = src.url || `urn:source:${sourceId}`;
  const res = await m.createManualPaper({
    arxiv_id: src.url ? parseArxivRef(src.url) : null,
    url,
    title: src.title || 'Untitled source',
    source_id: sourceId,
    published_at: src.published_at ? new Date(src.published_at).toISOString().slice(0, 10) : null,
    raw_content: src.raw_text || null,
    fetched_via: src.raw_text ? 'source' : null,
    rigor_prior: src.reliability_prior ?? null,
  });
  revalidatePath('/research');
  return { paperId: res.id, existed: res.existed };
}

// ---- Research phase 3: threads as living pages ------------------------------

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,59}$/;

// Rewrite a thread's living synthesis from its confirmed papers (one bounded call;
// every rewrite lands in thread_revisions). Admin-clicked only, never automatic.
export async function updateThreadSynthesisAction(slug: string): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const clean = String(slug ?? '').trim().toLowerCase();
  if (!SLUG_RE.test(clean)) throw new Error('Bad thread slug.');
  try {
    const r = await updateThreadSynthesis(clean, 'manual update from the thread page');
    if (r.ok) revalidatePath('/research');
    return r;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'synthesis error' };
  }
}

export async function setThreadStatusAction(slug: string, status: string): Promise<void> {
  await requireAdmin();
  const clean = String(slug ?? '').trim().toLowerCase();
  if (!SLUG_RE.test(clean)) throw new Error('Bad thread slug.');
  const allowed: ThreadStatus[] = ['open', 'settled', 'dormant'];
  if (!(allowed as string[]).includes(status)) throw new Error('Bad status.');
  const thread = await getThreadBySlug(clean);
  if (!thread) throw new Error('Thread not found.');
  await m.setThreadStatus(thread.id, status as ThreadStatus);
  revalidatePath('/research');
}

// ---- Research engine (migration 0046) ---------------------------------------
// The day-keyed checkpointed engine (lib/research/engine.ts): the cron route
// is the scheduled driver, this backs a future console's manual tick. Always
// operates on TODAY's run (day-keyed, singleton per UTC day) rather than a
// client-held run id. Failures return as DATA (never thrown): production
// server actions redact thrown messages, and the console needs the real note
// (the scanTickAction pattern).
export async function researchTickAction(): Promise<
  (ResearchProgress & { busy?: boolean; error?: string }) | { error: string }
> {
  await requireAdmin();
  const { runId, day } = await getOrCreateTodayResearchRun();
  const run = await getResearchRun(runId);
  if (!run) return { error: 'Run not found.' };
  if (!(await claimResearchRun(runId))) {
    return {
      runId, day: run.day, step: run.step, done: run.status === 'completed',
      counters: {
        scanned: run.scanned_count, pulled: run.pulled_count,
        kept: run.kept_count, rejected: run.rejected_count,
        analyzed: 0,
      },
      notes: [], busy: true,
    };
  }
  try {
    const progress = await advanceResearchRun(runId, Date.now() + 50_000);
    revalidatePath('/research/settings');
    return progress;
  } catch (e) {
    const msg = String((e as Error)?.message ?? 'research error');
    await m.failResearchRun(runId, msg).catch(() => {});
    return { day, done: false, error: msg };
  }
}

export async function setResearchEnabledAction(enabled: boolean): Promise<void> {
  await requireAdmin();
  await m.setResearchEnabled(Boolean(enabled));
  revalidatePath('/research/settings');
}
