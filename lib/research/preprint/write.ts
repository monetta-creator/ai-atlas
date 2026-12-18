import { routedStructured } from '../../model-route';
import { fetchCandidateText, MIN_READABLE_CHARS } from '../../pipeline/web';
import {
  cleanItem, isComplete, ITEM_FIELDS, overLimit, ownLinks, paperLinks, quoteInSource, unsupportedNumbers,
  WORD_LIMITS, wordCount, type ItemField, type ItemLink, type ItemText,
} from './core.ts';
import { CHECK_SYSTEM, FIX_SYSTEM, ITEM_SYSTEM, NOTES_SYSTEM, SHORTEN_SYSTEM } from './prompts.ts';
import { isTopicSlug, TOPIC_SLUGS, type TopicSlug } from './topics.ts';

// One paper into one finished item. A cheap model reads the whole paper and
// takes notes, then writes from the notes, then checks the item against the
// paper; code verifies the numbers, the checker's quotes and the lengths
// (core.ts). Two steps read better than one: asked to read and be brief at
// once, the same model wrote clipped, jargon-heavy lines (measured
// 2026-12-18), and a stronger editor model did not improve on it.

export const PREPRINT_MODEL = () => process.env.PREPRINT_MODEL?.trim() || 'claude-haiku-5-5';

// About 40k tokens: whole papers, without the long tail of appendices.
const FULL_TEXT_CHARS = 150_000;
const CALL_TIMEOUT_MS = 120_000;

const str = { type: 'string' };
const object = (properties: Record<string, object>) => ({
  type: 'object', additionalProperties: false, properties, required: Object.keys(properties),
});

const NOTES_SCHEMA = object({
  finding: str, tested_on: str, so_what: str, reasons_to_trust: str, reasons_to_doubt: str,
});
const ITEM_SCHEMA = object({
  headline: str, takeaway: str, why: str, but: str,
  topics: { type: 'array', items: { type: 'string', enum: [...TOPIC_SLUGS] } },
});
const CHECK_SCHEMA = object({
  problems: {
    type: 'array',
    items: object({ field: { type: 'string', enum: [...ITEM_FIELDS] }, wrong: str, quote: str }),
  },
});

export interface PaperNotes {
  finding: string; tested_on: string; so_what: string; reasons_to_trust: string; reasons_to_doubt: string;
}

export interface WrittenItem extends ItemText {
  topics: TopicSlug[];
  links: ItemLink[];
  notes: PaperNotes;
  model: string;
}

export interface PaperForBrief {
  id: string; arxiv_id: string | null; url: string; title: string;
  abstract: string | null; comments: string | null; brief_topic: string | null;
}

// The whole paper, in memory only: papers.raw_content keeps a shorter cut.
export async function fetchFullText(arxivId: string): Promise<string | null> {
  for (const url of [`https://arxiv.org/html/${arxivId}`, `https://arxiv.org/pdf/${arxivId}`]) {
    try {
      const { text } = await fetchCandidateText(url, { maxChars: FULL_TEXT_CHARS, allowFallback: false });
      if (text.length >= MIN_READABLE_CHARS * 10) return text;
    } catch { /* many papers have no HTML version; the PDF is next */ }
  }
  return null;
}

export async function writeItem(p: PaperForBrief): Promise<WrittenItem> {
  const model = PREPRINT_MODEL();
  const body = p.arxiv_id ? await fetchFullText(p.arxiv_id) : null;
  if (!body) throw new Error('no full text');
  const abstract = p.abstract ?? '';
  const source = `${p.title}\n${abstract}\n${body}`;
  const paper = `PAPER: ${p.title}\nABSTRACT: ${abstract}\n\nFULL TEXT:\n${body}`;
  const call = <T>(o: { system: string; user: string; tool: string; schema: object; maxTokens: number; feature: string }) =>
    routedStructured<T>({
      model, system: o.system, user: o.user, toolName: o.tool, toolDescription: 'Return the result.',
      schema: o.schema, maxTokens: o.maxTokens, timeoutMs: CALL_TIMEOUT_MS, feature: o.feature,
      metadata: { paper_id: p.id, arxiv_id: p.arxiv_id },
    });

  const notes = await call<PaperNotes>({
    system: NOTES_SYSTEM, user: paper, tool: 'submit_notes', schema: NOTES_SCHEMA, maxTokens: 1500, feature: 'preprint_write',
  });

  type RawItem = Partial<Record<ItemField, string>> & { topics?: string[] };
  const brief = `PAPER TITLE: ${p.title}\nNOTES:\n${JSON.stringify(notes)}`;
  const first = await call<RawItem>({
    system: ITEM_SYSTEM, user: brief, tool: 'submit_item', schema: ITEM_SCHEMA, maxTokens: 900, feature: 'preprint_write',
  });
  let item = cleanItem(first);
  const topics = [...new Set((first.topics ?? []).filter(isTopicSlug))].slice(0, 3);
  if (!topics.length && isTopicSlug(p.brief_topic)) topics.push(p.brief_topic);

  // Up to two rounds: facts first, then length. A round rewrites only the
  // fields with a reason, so a good line is never padded by a nearby fix.
  for (let round = 0; round < 2; round++) {
    const reasons = new Map<ItemField, string[]>();
    const add = (f: ItemField, why: string) => reasons.set(f, [...(reasons.get(f) ?? []), why]);
    for (const f of ITEM_FIELDS) {
      const bad = unsupportedNumbers(item[f], source);
      if (bad.length) add(f, `the paper does not state ${bad.join(', ')}`);
    }
    const { problems } = await call<{ problems?: { field: ItemField; wrong: string; quote: string }[] }>({
      system: CHECK_SYSTEM, user: `${paper}\n\nITEM TO CHECK:\n${JSON.stringify(item)}`,
      tool: 'submit_check', schema: CHECK_SCHEMA, maxTokens: 900, feature: 'preprint_check',
    });
    for (const x of problems ?? []) {
      if (ITEM_FIELDS.includes(x.field) && quoteInSource(x.quote ?? '', source)) add(x.field, `${x.wrong} The paper says: "${x.quote}"`);
    }
    for (const f of overLimit(item)) add(f, `it is ${wordCount(item[f])} words; the limit is ${WORD_LIMITS[f].soft}`);
    if (!reasons.size) break;
    const fixed = cleanItem(await call<RawItem>({
      system: FIX_SYSTEM,
      user: `${brief}\n\nDRAFT:\n${JSON.stringify(item)}\n\nFIX:\n${[...reasons].map(([f, w]) => `${f}: ${w.join(' Also, ')}`).join('\n')}`,
      tool: 'submit_item', schema: ITEM_SCHEMA, maxTokens: 900, feature: 'preprint_write',
    }));
    const next = { ...item };
    for (const f of reasons.keys()) if (wordCount(fixed[f]) >= 3) next[f] = fixed[f];
    item = next;
  }

  // Still over the hard limit: one call that only shortens, with no paper or
  // notes in view, so it has nothing to add.
  const rescue = overLimit(item, 'hard');
  if (rescue.length) {
    const short = cleanItem(await call<RawItem>({
      system: SHORTEN_SYSTEM,
      user: rescue.map((f) => `${f} (at most ${WORD_LIMITS[f].soft} words): ${item[f]}`).join('\n'),
      tool: 'submit_item', schema: object(Object.fromEntries(rescue.map((f) => [f, str]))), maxTokens: 500, feature: 'preprint_write',
    }));
    for (const f of rescue) if (wordCount(short[f]) >= 3) item = { ...item, [f]: short[f] };
  }

  if (!isComplete(item)) throw new Error('incomplete item');
  const long = overLimit(item, 'hard');
  if (long.length) throw new Error(`too long: ${long.join(', ')}`);
  const bad = ITEM_FIELDS.flatMap((f) => unsupportedNumbers(item[f], source));
  if (bad.length) throw new Error(`numbers not in the paper: ${bad.join(', ')}`);

  return { ...item, topics, notes, model, links: [...paperLinks(p.arxiv_id, p.url), ...ownLinks(abstract, p.comments ?? '', body)] };
}
