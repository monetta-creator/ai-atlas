import { researchStructured, resolvedModel } from '../model-route';
import * as m from '../../mutations';
import { countPendingPapers, getResearchPrefs } from '../../data';
import { KEEP_SCORE, wordCount } from './core.ts';
import { SCORE_SYSTEM } from './prompts.ts';
import { OTHER_TOPIC, TOPIC_SLUGS, isTopicSlug } from './topics.ts';

// Every pulled paper gets one score for one reader, from its title and
// abstract. This replaced the argument-map triage charter on 2026-12-18: a
// paper no longer has to bear on the map to be worth reading. Chunks are
// claimed atomically, so several run at once without scoring a paper twice.

const SCORE_CHUNK = 25;
const ABSTRACT_CLIP = 1300;

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['scores'],
  properties: {
    scores: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['i', 'score', 'topic', 'line'],
        properties: {
          i: { type: 'integer', description: 'the paper index' },
          score: { type: 'integer', description: '0 to 100' },
          topic: { type: 'string', enum: [...TOPIC_SLUGS, OTHER_TOPIC] },
          line: { type: 'string' },
        },
      },
    },
  },
};

// The console's cheap-model pick, else GLM when OpenRouter is configured, else
// the dispatcher's Haiku fallback.
export function scoreModel(picked: string | null): string | null {
  return picked?.trim() || (process.env.OPENROUTER_API_KEY ? 'z-ai/glm-5.3-flash' : 'claude-haiku-5-5');
}

interface Scorable { id: string; title: string; abstract: string | null }

// One model call over up to SCORE_CHUNK papers, saved. Returns the ids the
// model left out, which is a cut-off answer rather than a verdict.
export async function scoreBatch(papers: Scorable[], runId: string | null = null): Promise<{ kept: number; scored: number; missed: string[] }> {
  const model = scoreModel((await getResearchPrefs()).triage_model);
  const out = await researchStructured<{ scores?: { i: number; score: number; topic: string; line: string }[] }>({
    model, system: SCORE_SYSTEM,
    user: papers.map((p, i) => `[${i}] ${p.title}\n${(p.abstract ?? '').slice(0, ABSTRACT_CLIP)}`).join('\n\n'),
    toolName: 'submit_scores', toolDescription: 'Return a score for every paper index.',
    // Headroom on purpose: cut-off output reads as missing papers.
    schema: SCHEMA, maxTokens: 8000, timeoutMs: 120_000, feature: 'preprint_score',
    metadata: { research_run: runId },
  });
  const rows: m.PaperScoreRow[] = [];
  const seen = new Set<number>();
  for (const s of Array.isArray(out.scores) ? out.scores : []) {
    const p = papers[s.i];
    const score = Math.round(Number(s.score));
    if (!p || seen.has(s.i) || !Number.isFinite(score)) continue;
    seen.add(s.i);
    const clamped = Math.max(0, Math.min(100, score));
    const line = String(s.line ?? '').replace(/\s*\u2014\s*/g, ', ').replace(/\s+/g, ' ').trim();
    rows.push({
      id: p.id, score: clamped, topic: isTopicSlug(s.topic) ? s.topic : OTHER_TOPIC,
      line: clamped >= KEEP_SCORE && wordCount(line) >= 4 ? line.slice(0, 300) : null,
    });
  }
  await m.savePaperScores(rows, resolvedModel(model), KEEP_SCORE);
  return {
    scored: rows.length, kept: rows.filter((r) => r.score >= KEEP_SCORE).length,
    missed: papers.filter((_, i) => !seen.has(i)).map((p) => p.id),
  };
}

export async function scorePapersChunk(runId: string | null): Promise<{ processed: number; kept: number; exhausted: number }> {
  const papers = await m.claimPendingPapers(SCORE_CHUNK);
  if (!papers.length) {
    // Nothing claimable: papers that burned every attempt without a score are
    // closed here, so the queue cannot spin on them.
    const exhausted = await m.rejectExhaustedTriagePapers();
    if (runId) await m.recomputeResearchRunCounts(runId);
    return { processed: 0, kept: 0, exhausted };
  }
  try {
    const r = await scoreBatch(papers, runId);
    if (r.missed.length) await m.releaseTriageClaims(r.missed);
    if (runId) await m.recomputeResearchRunCounts(runId);
    return { processed: r.scored, kept: r.kept, exhausted: 0 };
  } catch (e) {
    await m.releaseTriageClaims(papers.map((p) => p.id)).catch(() => {});
    throw e;
  }
}

// Score everything waiting, `pool` chunks at a time, until the deadline.
export async function scoreBacklog(opts: { deadlineAt: number; pool?: number; runId?: string | null; onRound?: (left: number) => void }): Promise<{ scored: number; left: number; errors: string[] }> {
  const errors: string[] = [];
  let scored = 0;
  let badRounds = 0;
  let left = await countPendingPapers();
  while (left > 0 && Date.now() < opts.deadlineAt && badRounds < 3) {
    const want = Math.min(opts.pool ?? 6, Math.ceil(left / SCORE_CHUNK));
    const round = await Promise.allSettled(Array.from({ length: want }, () => scorePapersChunk(opts.runId ?? null)));
    let moved = 0;
    for (const r of round) {
      if (r.status === 'fulfilled') moved += r.value.processed + r.value.exhausted;
      else errors.push(String((r.reason as Error)?.message ?? 'error').slice(0, 160));
    }
    scored += moved;
    badRounds = moved ? 0 : badRounds + 1;
    left = await countPendingPapers();
    opts.onRound?.(left);
  }
  return { scored, left, errors };
}
