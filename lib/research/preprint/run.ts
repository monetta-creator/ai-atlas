import { routedStructured } from '../../model-route';
import {
  countScoredSince, getBriefCandidates, getBriefPapers, getIssueProgress, getIssueTakeaways, getSteeringNote, getTopicFindings, getTopicNote,
  type BriefCandidate,
} from '../../data';
import {
  addPreprintItem, getOrCreatePreprintIssue, publishPreprintIssue, saveTopicNote, setPreprintCompares, setPreprintPicks,
} from '../../mutations';
import { findCompares } from '../../newsletters/compare';
import { arrangePicks, CANDIDATE_DAYS, ISSUE_SIZE, PICK_SCORE, wordCount } from './core.ts';
import { pickSystem, TOPIC_SYSTEM } from './prompts.ts';
import { TOPICS } from './topics.ts';
import { PREPRINT_MODEL, writeItem } from './write';

// Building one day's issue: pick, write, publish. Every step is stored before
// the next begins, so a run that dies resumes where it stopped. No human gate
// anywhere (the maintainer's decision, 2026-12-18).

const WRITE_POOL = 3;
const MAX_TRIES = 14; // picks tried before settling for a shorter issue

export interface BuildResult { published: boolean; alreadyPublished: boolean; items: number; notes: string[] }

export async function choosePicks(day: string, pool: BriefCandidate[]): Promise<string[]> {
  const asCandidate = (c: BriefCandidate) => ({ id: c.id, topic: c.brief_topic ?? 'other', score: c.brief_score });
  const steering = await getSteeringNote().catch(() => null);
  const out = await routedStructured<{ picks?: { i: number; why: string }[]; visual?: number }>({
    model: PREPRINT_MODEL(),
    system: pickSystem(steering),
    user: pool.map((p, i) => `[${i}] (${p.brief_topic}) ${p.title}\n${(p.abstract ?? '').slice(0, 800)}`).join('\n\n'),
    toolName: 'submit_picks', toolDescription: 'Return the picks, best first, and the visual pick.',
    schema: {
      type: 'object', additionalProperties: false, required: ['picks', 'visual'],
      properties: {
        visual: { type: 'integer', description: 'index of the best visual or document paper, or -1' },
        picks: {
          type: 'array',
          items: {
            type: 'object', additionalProperties: false, required: ['i', 'why'],
            properties: { i: { type: 'integer' }, why: { type: 'string', description: 'one short sentence' } },
          },
        },
      },
    },
    maxTokens: 2000, timeoutMs: 120_000, feature: 'preprint_pick', metadata: { day },
  });
  const ranked = (Array.isArray(out.picks) ? out.picks : []).flatMap((k) => (pool[k.i] ? [asCandidate(pool[k.i])] : []));
  const visual = pool[out.visual ?? -1];
  return arrangePicks(ranked, pool.map(asCandidate), visual ? asCandidate(visual) : null).slice(0, MAX_TRIES).map((c) => c.id);
}

export async function buildPreprintIssue(
  day: string,
  opts: { deadlineAt: number; publishedAt?: string } = { deadlineAt: Date.now() + 600_000 }
): Promise<BuildResult> {
  const notes: string[] = [];
  const issue = await getOrCreatePreprintIssue(day);
  if (issue.status === 'published') return { published: true, alreadyPublished: true, items: 0, notes };

  let picks = issue.picks;
  if (!picks.length) {
    const pool = await getBriefCandidates(day, CANDIDATE_DAYS, PICK_SCORE);
    if (!pool.length) {
      notes.push('brief: no paper cleared the bar, nothing to publish');
      return { published: false, alreadyPublished: false, items: 0, notes };
    }
    picks = await choosePicks(day, pool);
    await setPreprintPicks(issue.id, picks, await countScoredSince(day, CANDIDATE_DAYS));
  }

  // Write down the list until five are done. A paper that cannot be fetched or
  // fails its checks gives way to the next pick.
  const papers = await getBriefPapers(picks);
  const rank = new Map(picks.map((id, i) => [id, i + 1]));
  let done = new Set((await getIssueProgress(issue.id)).map((p) => p.paper_id));
  const failed = new Set<string>();
  while (done.size < ISSUE_SIZE && Date.now() < opts.deadlineAt) {
    const next = papers.filter((p) => !done.has(p.id) && !failed.has(p.id)).slice(0, Math.min(WRITE_POOL, ISSUE_SIZE - done.size));
    if (!next.length) break;
    const results = await Promise.allSettled(next.map(async (p) => addPreprintItem(issue.id, p.id, rank.get(p.id) ?? 99, await writeItem(p))));
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        failed.add(next[i].id);
        notes.push(`brief: skipped ${next[i].arxiv_id ?? next[i].id}: ${String((r.reason as Error)?.message ?? 'error').slice(0, 140)}`);
      } else if (!r.value) failed.add(next[i].id);
    });
    done = new Set((await getIssueProgress(issue.id)).map((p) => p.paper_id));
  }
  const outOfTime = done.size < ISSUE_SIZE && papers.some((p) => !done.has(p.id) && !failed.has(p.id));
  if (!done.size || outOfTime) {
    notes.push(`brief: ${done.size} of ${ISSUE_SIZE} written, not published yet`);
    return { published: false, alreadyPublished: false, items: done.size, notes };
  }
  await drawCompares(issue.id);
  const published = await publishPreprintIssue(issue.id, ISSUE_SIZE, opts.publishedAt);
  notes.push(`brief: published ${Math.min(done.size, ISSUE_SIZE)} paper${done.size === 1 ? '' : 's'}`);
  return { published, alreadyPublished: false, items: done.size, notes };
}

// The pairs of numbers the issue's items compare, for the small bars.
export async function drawCompares(issueId: string): Promise<number> {
  const items = await getIssueTakeaways(issueId);
  const pairs = await findCompares(items.map((i) => i.takeaway), { model: PREPRINT_MODEL(), feature: 'preprint_write' });
  await setPreprintCompares(issueId, items.map((i, n) => ({ paper_id: i.paper_id, compare: pairs[n] })));
  return pairs.filter(Boolean).length;
}

// ---------------------------------------------------------------- topic notes

const NOTE_MAX_AGE_DAYS = 6;
const NOTE_MIN_FINDINGS = 4;

// "What we know now" per topic: rewritten when the note is about a week old
// and new findings exist. Four topics at a time, a few hundred words each.
export async function refreshTopicNotes(opts: { deadlineAt: number; force?: boolean }): Promise<{ updated: number; notes: string[] }> {
  const notes: string[] = [];
  let updated = 0;
  const queue = [...TOPICS];
  const work = async () => {
    for (let t = queue.shift(); t && Date.now() < opts.deadlineAt; t = queue.shift()) {
      try {
        const current = await getTopicNote(t.slug);
        const ageDays = current ? (Date.now() - Date.parse(current.updated_at)) / 86_400_000 : Infinity;
        if (!opts.force && ageDays < NOTE_MAX_AGE_DAYS) continue;
        const findings = await getTopicFindings(t.slug);
        if (findings.length < NOTE_MIN_FINDINGS) continue;
        const known = new Set(current?.points.flatMap((p) => p.paper_ids) ?? []);
        if (!opts.force && current && findings.every((f) => known.has(f.id) || f.day <= current.updated_at.slice(0, 10))) continue;
        const model = PREPRINT_MODEL();
        const out = await routedStructured<{ points?: { text: string; ids: number[] }[] }>({
          model, system: TOPIC_SYSTEM,
          user: `TOPIC: ${t.label}. ${t.about}\n\nFINDINGS:\n${findings.map((f, i) => `[${i}] (${f.day}) ${f.text}`).join('\n')}`,
          toolName: 'submit_note', toolDescription: 'Return the points of the note.',
          schema: {
            type: 'object', additionalProperties: false, required: ['points'],
            properties: {
              points: {
                type: 'array',
                items: {
                  type: 'object', additionalProperties: false, required: ['text', 'ids'],
                  properties: { text: { type: 'string' }, ids: { type: 'array', items: { type: 'integer' } } },
                },
              },
            },
          },
          maxTokens: 1500, timeoutMs: 90_000, feature: 'preprint_topics', metadata: { topic: t.slug },
        });
        // A point with no finding behind it is dropped.
        const points = (out.points ?? []).flatMap((p) => {
          const ids = [...new Set((p.ids ?? []).flatMap((i) => (findings[i] ? [findings[i].id] : [])))];
          const text = String(p.text ?? '').replace(/\s*\u2014\s*/g, ', ').replace(/\s*\[\d+(?:,\s*\d+)*\]/g, '').replace(/\s+/g, ' ').trim();
          return ids.length && wordCount(text) >= 5 ? [{ text, paper_ids: ids.slice(0, 5) }] : [];
        }).slice(0, 5);
        if (points.length < 2) { notes.push(`topics: ${t.slug} came back too thin, kept the old note`); continue; }
        await saveTopicNote(t.slug, points, model);
        updated++;
      } catch (e) {
        notes.push(`topics: ${t.slug} failed: ${String((e as Error)?.message ?? 'error').slice(0, 120)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, work));
  return { updated, notes };
}
