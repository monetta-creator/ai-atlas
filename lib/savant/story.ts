import Anthropic from '@anthropic-ai/sdk';
import { recordApiCall, type ApiUsage } from '../cost';
import { claudeCaps, withThinkingHeadroom } from '../llm/claude-caps';
import { METRIC_DEFS } from './metric-codes';
import { dossierBrief, type Dossier } from './dossier-core';
import { EXHIBIT_CAP, validateStory, type StoryContext } from './story-core';
import { LIKELIHOOD_SCALE, type SavantStory } from './story-types';
import type { SavantSteer } from './control';
import type { PlanPayload } from './types';

// Savant 2's analysis-and-story leg (2026-12-06), on the write model (Opus
// by default: the one call where the strongest model pays for itself). It
// gets the evidence file and nothing else to cite, weighs the competing
// explanations, states the judgments in estimative language, and writes the
// story with the exhibits it chooses from a fixed kit (story-types.ts).
// The output goes through validateStory: cites only to the evidence file's
// sources, links only to its urls and the Atlas pages given, every exhibit
// number traced to the evidence, every excerpt a passage the research read.
// Streams: a 3,000-word story with thinking runs several minutes.

const TONE = (t: number) =>
  t < 30 ? 'Spare and analytic: short paragraphs, the evidence carries the story, little scene-setting.'
    : t < 70 ? 'Analytic with narrative drive: open on something concrete, keep the reader moving, every scene earns its place with evidence.'
      : 'Narrative long-form: scenes, people and documents carry the story, the analysis is woven through it; still every factual sentence is sourced.';

const SKEPTIC = [
  'Give the obvious reading its due.',
  'Test the obvious reading against the strongest alternative.',
  'Treat the public narrative as a claim to test, not a fact.',
  'Treat every claim by an interested party as unproven until a document or an outside measurement supports it.',
];

const EXHIBIT_KIT = `EXHIBITS. Choose the ones that carry this story; never decorate. Each has id ("x1"...), kind, title (a headline that states the point, not a label), caption (one or two sentences on what to look at), sources (evidence-file ids like "d3"). Kinds and their extra fields:
- keynumbers: items [{value, label, source}], 2 to 4 figures, each value exactly as the evidence file states it.
- timeline: events [{date YYYY-MM-DD or YYYY-MM, title, detail?, source?}], the sequence that matters.
- ach: analysis of competing hypotheses. hypotheses [{id "h1", label}], evidence [{id "e1", text, source}], cells [{h, e, fit -2..2}] (-2 strongly inconsistent, 2 strongly consistent), reading (which explanation survives and why). The most valuable exhibit when the explanations compete.
- bars: measure, unit, items [{label, value number, source, highlight?}], values exactly from the evidence file and comparable (same unit, same basis).
- series: a line chart the server draws from the metrics warehouse: query {metric, entities [company slugs], from?, to?}. Use the metric codes and company slugs listed below only.
- network: nodes [{id, label, group company|lab|regulator|investor|person|product|other}], edges [{from, to, label, source?}], who is tied to whom and how (money, contracts, people).
- excerpt: source, text (a passage the research quoted, verbatim, at most 80 words), highlights [exact phrases inside text], note? (what to notice). For the document that matters.
- quadrant: x {low, high}, y {low, high}, points [{label, x 0..1, y 0..1, note?, source?}]. Savant's own assessment, said so in the caption.
- table: columns [..], rows [{cells [..], source?}], for a comparison a chart cannot hold.
- flow: steps [{title, detail, source?}], a mechanism or a money trail.
- evidence: the evidence board (every source by grade); no extra fields.
Place each exhibit with a block {"type":"exhibit","id":"x1"} right after the paragraph it supports.`;

const system = (steer: SavantSteer) =>
  `You are Savant, the investigations desk of The AI Atlas, an independent publication about the AI economy. ` +
  `Readers: ${steer.audienceNote} ` +
  `You write the week's investigation as an intelligence analyst who also writes long-form narrative journalism ` +
  `of the highest standard: the judgment up front, then a story that earns it, built only on the evidence file.\n\n` +
  `THE JUDGMENTS. Three to five, bottom line up front, each one sentence a busy executive could act on. Each takes ` +
  `a likelihood word from this scale exactly: ${LIKELIHOOD_SCALE.map((x) => `${x.word} (${x.lo} to ${x.hi} percent)`).join(', ')}; ` +
  `and a confidence (low, moderate, high) that reflects the quality of the evidence (source grades, independent ` +
  `corroboration, how direct it is), never how strongly you feel. Each basis says why in two or three sentences with cites.\n\n` +
  `THE STORY. Open on something concrete: a document, a number, a moment, a contradiction. Not a summary. Set out ` +
  `the key question and why it matters now. Walk the evidence in the order that builds understanding. Test the ` +
  `competing explanations against each other and say which evidence discriminates between them. Give the target's ` +
  `own explanation fairly, in its own words where the research quoted them. Say plainly what could not be verified. ` +
  `End on what happens next and what to watch. Section headings (blocks of type "h") every 400 to 700 words, written ` +
  `as plain statements, not labels. At most two pull quotes (type "quote"), lifted from your own text. Callouts ` +
  `(type "callout", tone finding|counter|method|note) for a key finding or a method note, sparingly. ${TONE(steer.tone)} ` +
  `About ${steer.lengthWords} words of story paragraphs.\n\n` +
  `SOURCING. Every factual sentence ends with one or more cites like [^d3], using only the evidence file's source ids, ` +
  `and only for what that source actually says. Every number exactly as the evidence file states it; no number that ` +
  `is not in the evidence file; no arithmetic on its numbers unless you show both inputs. Grade A sources are primary ` +
  `documents or official data, B established reporting or the company's own statement, C single-source, D ` +
  `unverified: say "reported" or "unconfirmed" for C and D. Never state or imply wrongdoing (fraud, misleading, ` +
  `illegal, violation) unless a court, regulator or filing in the evidence file states it, and then attribute it to ` +
  `that document. Analysis and inference are yours: mark them as judgment ("we judge", "this suggests"), never as fact. ` +
  `${SKEPTIC[steer.skepticism] ?? SKEPTIC[2]}\n\n` +
  `THE CASE AGAINST. The strongest case against your judgments, argued in good faith by someone who knows the ` +
  `evidence. Then what would change your view: specific events, documents or numbers.\n\n` +
  `METHOD. Two to four sentences: what was read, what could not be checked, and the limits of public information.\n\n` +
  `LINKS. You may link a position on the Atlas's map with [plain words](href) using the hrefs given, sparingly, ` +
  `when the story bears on it. Never print a position code.\n\n` +
  `${EXHIBIT_KIT} At most ${EXHIBIT_CAP[steer.visual]} exhibits; ${steer.visual === 'light' ? 'two or three is right' : steer.visual === 'max' ? 'use as many as genuinely help, and always the ach matrix when explanations compete' : 'four to six is right, including the ach matrix when explanations compete'}.\n\n` +
  `VOICE. Plain words, concrete nouns, active verbs. Short sentences beside long ones. No hype, no clichés, no ` +
  `rhetorical questions in a row, no "in conclusion". Never mention how the publication works inside (no "argument ` +
  `map", "evidence rows", "signals", tags or codes). Never use an em dash; use a comma, a colon or a period.` +
  (steer.avoid.length ? ` Never name: ${steer.avoid.join(', ')}.` : '') +
  `\n\nReturn the issue only by calling the submit_story tool, once, with the complete story.`;

const STORY_TOOL = {
  name: 'submit_story',
  description: "Submit the week's investigation: judgments, the story blocks, exhibits, the case against, what would change the view, and the method note.",
  input_schema: {
    type: 'object',
    properties: {
      kicker: { type: 'string', description: 'two to four words above the title' },
      title: { type: 'string', description: 'a headline that states the finding, under 90 characters' },
      dek: { type: 'string', description: 'one or two sentences under the title' },
      question: { type: 'string', description: 'the key question the investigation set out to answer' },
      judgments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            likelihood: { type: 'string', enum: LIKELIHOOD_SCALE.map((x) => x.word) },
            confidence: { type: 'string', enum: ['low', 'moderate', 'high'] },
            basis: { type: 'string', description: 'markdown with [^dN] cites' },
          },
          required: ['text', 'likelihood', 'confidence', 'basis'],
        },
      },
      blocks: {
        type: 'array',
        description: 'the story in order: {type:"p", md}, {type:"h", id, text}, {type:"quote", text}, {type:"exhibit", id}, {type:"callout", tone, title, md}',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['p', 'h', 'quote', 'exhibit', 'callout'] },
            md: { type: 'string' }, id: { type: 'string' }, text: { type: 'string' },
            tone: { type: 'string', enum: ['finding', 'counter', 'method', 'note'] }, title: { type: 'string' },
          },
          required: ['type'],
        },
      },
      exhibits: { type: 'array', items: { type: 'object', description: 'one exhibit of a kind from the kit, with its fields' } },
      counter: { type: 'string', description: 'markdown with cites: the strongest case against' },
      change_view: { type: 'array', items: { type: 'string' } },
      method: { type: 'string', description: 'markdown, two to four sentences' },
    },
    required: ['title', 'dek', 'question', 'judgments', 'blocks', 'exhibits', 'counter', 'change_view', 'method'],
  },
};

export interface WriteResult { story: SavantStory; dropped: string[]; ms: number }

export async function writeStory(input: {
  plan: PlanPayload;
  dossier: Dossier;
  steer: SavantSteer;
  model: string;
  weekEnd: string;
  positions: { href: string; code: string; statement: string }[];
  companies: { slug: string; name: string }[];
  timeoutMs: number;
}): Promise<WriteResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  const client = new Anthropic({ apiKey, timeout: input.timeoutMs, maxRetries: 0 });
  const caps = claudeCaps(input.model);
  const d = input.dossier;
  const user = [
    `WEEK ENDING ${input.weekEnd}.`,
    `TARGET: ${d.target}`,
    `KEY QUESTION: ${d.question}`,
    input.plan.why ? `WHY THIS WEEK: ${input.plan.why}` : '',
    input.plan.took_question ? `A READER ASKED: "${input.plan.took_question}". Answer it in the story.` : '',
    '',
    'THE EVIDENCE FILE (the only material you may cite):',
    dossierBrief(d, 90_000),
    '',
    'POSITIONS YOU MAY LINK (href: statement):',
    ...input.positions.slice(0, 160).map((p) => `${p.href}: ${p.statement.slice(0, 120)}`),
    '',
    `METRIC CODES FOR SERIES EXHIBITS: ${METRIC_DEFS.map((m) => `${m.code} (${m.label})`).join(', ')}`,
    `COMPANY SLUGS FOR SERIES EXHIBITS: ${input.companies.map((c) => `${c.slug} (${c.name})`).join(', ') || 'none'}`,
    '',
    'Write the issue now and submit it with submit_story.',
  ].filter((l) => l !== null && l !== undefined).join('\n');

  const params = (messages: Anthropic.MessageParam[]) => ({
    model: input.model,
    max_tokens: withThinkingHeadroom(input.model, 24_000),
    system: [{ type: 'text', text: system(input.steer), cache_control: { type: 'ephemeral' } }],
    tools: [STORY_TOOL],
    tool_choice: caps.forcedTool ? { type: 'tool', name: 'submit_story' } : { type: 'auto' },
    ...(caps.effort ? { output_config: { effort: 'medium' } } : {}),
    messages,
  });
  const t0 = Date.now();
  const call = async (messages: Anthropic.MessageParam[]) => {
    const t = Date.now();
    const msg = await client.messages.stream(params(messages) as unknown as Anthropic.MessageStreamParams).finalMessage();
    await recordApiCall({ feature: 'savant_write', model: input.model, usage: msg.usage as ApiUsage, wallMs: Date.now() - t, metadata: { week_end: input.weekEnd, leg: 'write' } });
    return msg;
  };
  const base: Anthropic.MessageParam[] = [{ role: 'user', content: user }];
  let msg = await call(base);
  let tu = msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === 'submit_story');
  if (!tu && msg.stop_reason !== 'max_tokens') {
    msg = await call([...base, { role: 'assistant', content: msg.content as unknown as Anthropic.ContentBlockParam[] }, { role: 'user', content: 'Call submit_story now with the complete story.' }]);
    tu = msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === 'submit_story');
  }
  if (!tu) throw new Error(msg.stop_reason === 'max_tokens' ? 'The story was cut off at max_tokens.' : 'No story returned.');

  const allowHrefs = new Set(input.positions.map((p) => p.href));
  const ctx: StoryContext = { dossier: d, allowHrefs, visual: input.steer.visual };
  const { story, dropped } = validateStory(tu.input, ctx);
  if (!story.blocks.some((b) => b.type === 'p')) throw new Error('The story came back empty after validation.');
  return { story, dropped, ms: Date.now() - t0 };
}
