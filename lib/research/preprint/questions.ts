import { routedStructured } from '../../model-route';
import { getQuestionFindings, listQuestions } from '../../data';
import { saveQuestions } from '../../mutations';
import { JUDGE_SYSTEM, QUESTION_SYSTEM, SHORTLIST_SYSTEM } from './prompts.ts';
import { cleanPlacements, cleanQuestion, isOpen, MAX_QUESTIONS, type QuestionPaper, type QuestionText } from './questions-core.ts';
import { PREPRINT_MODEL } from './write';

// "What the research is arguing about": a few open questions a builder faces,
// with the papers that land on each side. The cheap model proposes the
// questions from recent findings (keeping the ones still live) and shortlists
// the evidence for each. Saying which side a result SUPPORTS goes to a
// stronger model on that shortlist alone: the cheap one filed papers about the
// failures of agent teams as support for agent teams (measured 2026-12-18).
// Code drops any question without papers on both sides.

const JUDGE_MODEL = () => process.env.PREPRINT_JUDGE_MODEL?.trim() || 'claude-sonnet-5-5';
const MAX_AGE_DAYS = 6;
const FINDINGS = 260;

const str = { type: 'string' };
const object = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });

export async function refreshQuestions(opts: { deadlineAt: number; force?: boolean; fresh?: boolean }): Promise<{ live: number; notes: string[] }> {
  const notes: string[] = [];
  const current = opts.fresh ? [] : await listQuestions();
  const newest = Math.max(0, ...current.map((q) => Date.parse(q.updated_at)));
  if (!opts.force && Date.now() - newest < MAX_AGE_DAYS * 86_400_000) return { live: current.length, notes };

  const findings = await getQuestionFindings(FINDINGS);
  if (findings.length < 40) return { live: current.length, notes };
  const model = PREPRINT_MODEL();
  const listed = findings.map((f, i) => `[${i}] ${f.text}`).join('\n');
  const ids = findings.map((f) => f.id);

  const proposed = await routedStructured<{ questions?: ({ keep_id: string } & Partial<QuestionText>)[] }>({
    model, system: QUESTION_SYSTEM,
    user: `QUESTIONS RUNNING NOW:\n${current.map((q) => `${q.id}: ${q.question} (${q.side_a} / ${q.side_b})`).join('\n') || '(none)'}\n\nRECENT FINDINGS:\n${listed}`,
    toolName: 'submit_questions', toolDescription: 'Return the open questions.',
    schema: object({ questions: { type: 'array', items: object({ keep_id: str, question: str, side_a: str, side_b: str }) } }),
    maxTokens: 1500, timeoutMs: 120_000, feature: 'preprint_topics', metadata: { step: 'questions' },
  });

  const known = new Map(current.map((q) => [q.id, q]));
  const texts = (Array.isArray(proposed.questions) ? proposed.questions : []).flatMap((raw) => {
    const kept = known.get(raw.keep_id);
    // A running question keeps its wording, so readers can follow it.
    const text = kept ? { question: kept.question, side_a: kept.side_a, side_b: kept.side_b } : cleanQuestion(raw);
    return text ? [{ id: kept?.id ?? null, ...text }] : [];
  }).slice(0, MAX_QUESTIONS + 3);

  const judged = await Promise.allSettled(texts.map(async (t) => {
    if (Date.now() > opts.deadlineAt) throw new Error('out of time');
    const short = await routedStructured<{ findings?: number[] }>({
      model, system: SHORTLIST_SYSTEM,
      user: `QUESTION: ${t.question}\nONE ANSWER: ${t.side_a}\nTHE OTHER: ${t.side_b}\n\nFINDINGS:\n${listed}`,
      toolName: 'submit_shortlist', toolDescription: 'Return the indexes of the findings that are evidence.',
      schema: object({ findings: { type: 'array', items: { type: 'integer' } } }),
      maxTokens: 800, timeoutMs: 120_000, feature: 'preprint_topics', metadata: { step: 'shortlist' },
    });
    const picked = [...new Set(Array.isArray(short.findings) ? short.findings : [])].filter((i) => findings[i]).slice(0, 18);
    const out = await routedStructured<{ summary?: string; papers?: { i: number; effect: string; side: string }[] }>({
      model: JUDGE_MODEL(), system: JUDGE_SYSTEM,
      user: `QUESTION: ${t.question}\na: ${t.side_a}\nb: ${t.side_b}\n\nFINDINGS:\n${picked.map((i, n) => `[${n}] ${findings[i].text}`).join('\n')}`,
      toolName: 'submit_sides', toolDescription: 'Place each finding and sum up.',
      schema: object({
        papers: { type: 'array', items: object({ i: { type: 'integer' }, effect: str, side: { type: 'string', enum: ['a', 'b', 'between', 'none'] } }) },
        summary: str,
      }),
      maxTokens: 3000, timeoutMs: 120_000, feature: 'preprint_topics', metadata: { step: 'sides' },
    });
    const summary = String(out.summary ?? '').replace(/\s*\u2014\s*/g, ', ').replace(/\s+/g, ' ').trim();
    return { ...t, summary, papers: cleanPlacements((Array.isArray(out.papers) ? out.papers : []).map((p) => ({ i: p.i, side: p.side, why: p.effect })), picked.map((i) => ids[i])) };
  }));

  const open: (QuestionText & { id: string | null; summary: string; papers: QuestionPaper[] })[] = [];
  for (const r of judged) {
    if (r.status === 'rejected') notes.push(`questions: one failed: ${String((r.reason as Error)?.message ?? 'error').slice(0, 120)}`);
    else if (isOpen(r.value.papers) && r.value.summary.length > 20) open.push(r.value);
  }
  if (open.length < 2) {
    notes.push('questions: too few held up, kept the old ones');
    return { live: current.length, notes };
  }
  // Most argued first: the question with the fullest smaller side.
  const smaller = (q: { papers: QuestionPaper[] }) => Math.min(q.papers.filter((p) => p.side === 'a').length, q.papers.filter((p) => p.side === 'b').length);
  open.sort((x, y) => smaller(y) - smaller(x) || y.papers.length - x.papers.length);
  const keep = open.slice(0, MAX_QUESTIONS);
  await saveQuestions(keep, model);
  notes.push(`questions: ${keep.length} open`);
  return { live: keep.length, notes };
}
