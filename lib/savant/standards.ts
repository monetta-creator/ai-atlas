import { routedStructured } from '../model-route';
import { applyPatches, deDash, type StoryContext, type StoryPatch } from './story-core';
import type { SavantStory } from './story-types';
import type { Dossier } from './dossier-core';
import type { EditorReview } from './types';

// Savant 2's standards editor (2026-12-06), on the editor model (Sonnet by
// default). Reads the story against the evidence file the way a standards
// desk reads an investigation before it runs: does each cited source say
// what the sentence says, is every number the source's number, is anything
// an allegation the documents do not make, is the target's side fairly put,
// are the likelihood and confidence words earned, is the counter-case real.
// It orders edits by target (block:N, judgment:N:text|basis, counter,
// exhibit:id); the write model then returns replacement text as patches,
// which applyPatches accepts only when they introduce no new number.
// Recommend-and-revise, never a gate: the issue publishes either way.

const EDITOR_SYSTEM =
  `You are the standards editor of Savant, an independent investigations desk writing about the AI economy. ` +
  `You read the draft against its evidence file before it publishes, as the standards desk of the best ` +
  `investigative publications does. Check, in order of importance: (1) every cited sentence says only what its ` +
  `cited source supports (compare against the source's quote and the evidence lines); (2) every number is the ` +
  `source's number, with the right unit and date; (3) nothing states or implies wrongdoing unless a grade A ` +
  `source (court, regulator, filing) says so, and then it is attributed; (4) the target's own explanation is ` +
  `fairly put; (5) the likelihood words and confidence levels are earned by the evidence (high confidence needs ` +
  `independent grade A or B corroboration); (6) the counter-case is the strongest honest one; (7) the prose: em ` +
  `dashes, internal jargon, a paragraph that asserts without a source, padding. Order edits only where something ` +
  `is wrong or weak; a clean draft gets few or none. Each edit names its target exactly as given (block:N, ` +
  `judgment:N:text, judgment:N:basis, counter, exhibit:ID) and says precisely what to change. Use cut to remove a ` +
  `paragraph or an exhibit that cannot be fixed. Then write a signed editor's note for readers, two to four ` +
  `sentences: what you checked and anything readers should weigh. Never use an em dash.`;

const EDITOR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    verdict: { type: 'string', enum: ['publish', 'publish_with_edits', 'hold'] },
    edits: {
      type: 'array',
      description: 'at most 12',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          target: { type: 'string', description: 'block:N, judgment:N:text, judgment:N:basis, counter or exhibit:ID' },
          problem: { type: 'string' },
          instruction: { type: 'string' },
          cut: { type: 'boolean', description: 'true to remove the target instead of rewriting it' },
        },
        required: ['target', 'problem', 'instruction', 'cut'],
      },
    },
    note: { type: 'string', description: "the signed editor's note for readers, two to four sentences" },
  },
  required: ['verdict', 'edits', 'note'],
};

const REVISE_SYSTEM =
  `You are Savant's writer, revising an investigation on the standards editor's orders. For each order, return ` +
  `the full replacement text for its target in the same markdown, keeping the [^dN] cites that still apply. Fix ` +
  `exactly what the order says; keep the voice. You may cut words, soften a claim, attribute it, or add a cite to ` +
  `a source in the evidence file that supports it. Never add a number that the original text or the evidence ` +
  `file does not state. Never use an em dash.`;

const REVISE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    patches: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { target: { type: 'string' }, md: { type: 'string' } },
        required: ['target', 'md'],
      },
    },
  },
  required: ['patches'],
};

// The draft as the editor reads it: every patchable piece numbered.
export function storyForReview(story: SavantStory): string {
  const out: string[] = [`TITLE: ${story.title}`, `DEK: ${story.dek}`, `QUESTION: ${story.question}`, '', 'JUDGMENTS:'];
  story.judgments.forEach((j, i) => out.push(`judgment:${i + 1}:text [${j.likelihood}, ${j.confidence} confidence] ${j.text}`, `judgment:${i + 1}:basis ${j.basis}`));
  out.push('', 'STORY:');
  story.blocks.forEach((b, i) => {
    const n = `block:${i + 1}`;
    if (b.type === 'p') out.push(`${n} ${b.md}`);
    else if (b.type === 'h') out.push(`(heading) ${b.text}`);
    else if (b.type === 'quote') out.push(`(pull quote) ${b.text}`);
    else if (b.type === 'callout') out.push(`${n} (callout, ${b.tone}: ${b.title}) ${b.md}`);
    else if (b.type === 'exhibit') {
      const e = story.exhibits.find((x) => x.id === b.id);
      if (e) out.push(`exhibit:${e.id} (${e.kind}) ${e.title}. ${e.caption} ${JSON.stringify(e).slice(0, 1500)}`);
    }
  });
  out.push('', `counter ${story.counter}`, '', `WHAT WOULD CHANGE THE VIEW: ${story.changeView.join(' | ')}`, `METHOD: ${story.method}`);
  return out.join('\n');
}

function sourcesForReview(d: Dossier, story: SavantStory): string {
  const used = new Set(story.sources.map((s) => s.id));
  return d.sources.filter((s) => used.has(s.id)).map((s) => {
    const ev = d.evidence.filter((e) => e.source === s.id).map((e) => `    - ${e.text}${e.figures.length ? ` [${e.figures.map((f) => `${f.label}: ${f.value}${f.unit ? ` ${f.unit}` : ''}${f.date ? ` (${f.date})` : ''}`).join('; ')}]` : ''}`);
    return [`[${s.id}] grade ${s.grade}, ${s.type}: ${s.title}${s.publisher ? `, ${s.publisher}` : ''}${s.date ? `, ${s.date}` : ''}`, s.quote ? `    quote: "${s.quote}"` : '', ...ev].filter(Boolean).join('\n');
  }).join('\n');
}

export async function standardsReview(input: {
  story: SavantStory;
  dossier: Dossier;
  checks: string[];
  model: string;
  editorName: string;
  weekEnd: string;
}): Promise<EditorReview> {
  const user = [
    storyForReview(input.story),
    '',
    'THE SOURCES THE DRAFT CITES, WITH WHAT THE RESEARCH FOUND IN EACH:',
    sourcesForReview(input.dossier, input.story),
    '',
    input.checks.length ? `AUTOMATED CHECKS THAT FIRED (confirm or dismiss each):\n${input.checks.map((c) => `- ${c}`).join('\n')}` : 'AUTOMATED CHECKS: none fired.',
    '',
    `You are ${input.editorName}. Do not sign the note; the signature is printed under it.`,
  ].join('\n');
  const out = await routedStructured<{ verdict?: string; edits?: { target: string; problem: string; instruction: string; cut: boolean }[]; note?: string }>({
    model: input.model,
    system: EDITOR_SYSTEM,
    user,
    toolName: 'submit_review',
    toolDescription: 'Return the verdict, the ordered edits and the signed editor\'s note.',
    schema: EDITOR_SCHEMA,
    maxTokens: 5000,
    timeoutMs: 180_000,
    effort: 'medium',
    feature: 'savant_editor',
    metadata: { week_end: input.weekEnd, leg: 'editor' },
  });
  const verdict = (['publish', 'publish_with_edits', 'hold'] as const).find((v) => v === out.verdict) ?? 'publish_with_edits';
  const edits = (out.edits ?? []).filter((e) => e && typeof e.target === 'string').slice(0, 12);
  return {
    name: input.editorName,
    verdict,
    requiredEdits: edits.filter((e) => !e.cut).map((e) => ({ section: e.target.trim(), instruction: deDash(`${e.problem} ${e.instruction}`.trim()).slice(0, 600) })),
    cuts: edits.filter((e) => e.cut).map((e) => ({ section: e.target.trim(), quote: '', reason: deDash(e.problem).slice(0, 300) })),
    note: stripSignature(deDash(String(out.note ?? '')).trim(), input.editorName).slice(0, 900),
    checks: input.checks,
  };
}

// The note prints above "Signed, <name>"; a model that signs it anyway
// ("..., Desk Editor") would sign twice.
export function stripSignature(note: string, name: string): string {
  const bare = name.replace(/^the\s+/i, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return note.replace(new RegExp(`[\\s,.;:–-]*(signed,?\\s*)?(the\\s+)?${bare}\\.?\\s*$`, 'i'), '').trim().replace(/([^.!?])$/, '$1.');
}

function targetText(story: SavantStory, target: string): string | null {
  let m: RegExpMatchArray | null;
  if ((m = target.match(/^block:(\d+)$/))) { const b = story.blocks[Number(m[1]) - 1]; return b && (b.type === 'p' || b.type === 'callout') ? b.md : null; }
  if ((m = target.match(/^judgment:(\d+):(text|basis)$/))) { const j = story.judgments[Number(m[1]) - 1]; return j ? (m[2] === 'text' ? j.text : j.basis) : null; }
  if (target === 'counter') return story.counter;
  return null;
}

export async function reviseStory(input: {
  story: SavantStory;
  review: EditorReview;
  ctx: StoryContext;
  model: string;
  weekEnd: string;
}): Promise<{ story: SavantStory; applied: number; rejected: string[] }> {
  const cuts: StoryPatch[] = input.review.cuts.map((c) => ({ target: c.section, md: null }));
  const orders = input.review.requiredEdits.map((e) => ({ ...e, text: targetText(input.story, e.section) })).filter((e) => e.text !== null);
  let patches: StoryPatch[] = [];
  if (orders.length) {
    const user = [
      'THE ORDERS (target, then the current text, then what to change):',
      ...orders.map((o) => `\n${o.section}\nCURRENT: ${o.text}\nORDER: ${o.instruction}`),
      '',
      'THE EVIDENCE FILE SOURCES YOU MAY CITE:',
      sourcesForReview(input.ctx.dossier, { ...input.story, sources: input.ctx.dossier.sources.map((s) => ({ ...s })) }),
    ].join('\n');
    const out = await routedStructured<{ patches?: { target: string; md: string }[] }>({
      model: input.model,
      system: REVISE_SYSTEM,
      user,
      toolName: 'submit_patches',
      toolDescription: 'Return the replacement text for each target.',
      schema: REVISE_SCHEMA,
      maxTokens: 6000,
      timeoutMs: 180_000,
      effort: 'low',
      feature: 'savant_revise',
      metadata: { week_end: input.weekEnd, leg: 'revise' },
    });
    const ordered = new Set(orders.map((o) => o.section));
    patches = (out.patches ?? []).filter((p) => p && ordered.has(String(p.target).trim())).map((p) => ({ target: String(p.target).trim(), md: String(p.md ?? '') }));
  }
  return applyPatches(input.story, [...cuts, ...patches], input.ctx);
}
