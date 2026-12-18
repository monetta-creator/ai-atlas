import { fetchArxivWindow } from './arxiv';
import * as m from '../mutations';

// The pull step: page through one submission-date window of arXiv (the
// categories in arxiv.ts) and upsert what is new. No AI cost. Upserts are
// idempotent on arxiv_id, so windows overlap freely and a re-run is a no-op.

interface PullPageResult {
  scanned: number;    // entries on this page
  inserted: number;   // papers new to the library
  total: number;      // entries in the whole window
  done: boolean;
}

export async function pullPage(runId: string, start: number, sinceISO: string, untilISO: string): Promise<PullPageResult> {
  // Reflect the live step; clear a prior transient failure so a resumed run heals.
  await m.updateResearchRun(runId, { step: 'pull', status: 'running', error: null });

  const page = await fetchArxivWindow(sinceISO, untilISO, start);
  // arXiv sometimes returns an empty 200 page, mid-window or for a whole
  // window. Reading it as "nothing left" would silently drop papers.
  if (!page.entries.length && start < page.totalResults) throw new Error('arXiv returned an empty page mid-window');
  if (!page.entries.length && start === 0) throw new Error('arXiv returned an empty window');

  const inserted = page.entries.length ? await m.upsertArxivPapers(runId, page.entries) : 0;
  await m.bumpResearchPullCounts(runId, page.entries.length, inserted);
  return {
    scanned: page.entries.length, inserted, total: page.totalResults,
    done: start + page.entries.length >= page.totalResults,
  };
}
