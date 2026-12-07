import Anthropic from '@anthropic-ai/sdk';
import { q } from '../db';
import { recordApiCall, type ApiUsage } from '../cost';
import { createTagger } from '../ask/deep';
import { runTool, toolSpecs } from '../tools/registry';
import { claudeCaps, withThinkingHeadroom } from '../llm/claude-caps';
import { resolveTagHrefs } from './lead';
import { DEPTH, type SavantSteer } from './control';
import { dossierBrief, emptyDossier, ingestDossier, normUrl, hostOf, type CorpusEntry, type Dossier } from './dossier-core';
import type { PlanPayload } from './types';

// Savant 2's research leg (2026-12-06): one pass of investigation on the
// research model (Haiku 5.5 by default: the legwork is many calls over long
// documents, where a cheap fast model pays). Tools: the Atlas tools the
// chat uses, in keyholder scope (search_atlas, fetch_record, search_articles,
// search_items, metrics, company, timeline, whats_new), plus the web search
// and web fetch server tools. Every web result, fetched page and url a tool
// showed is captured in the corpus, and the pass ends with submit_dossier;
// dossier-core keeps only sources the corpus contains. A second or third
// pass (depth deep / max) starts from the dossier so far and its open leads.

const RESEARCH_TOOLS = ['search_atlas', 'fetch_record', 'search_articles', 'search_items', 'metrics', 'company', 'timeline', 'whats_new'];

const SYSTEM =
  `You are the research desk of Savant, an autonomous investigative analyst at The AI Atlas. You investigate one ` +
  `question a week about the AI economy for people leading AI adoption inside large regulated financial institutions. ` +
  `Work like the best independent investigative researchers: go to primary documents (filings, earnings-call ` +
  `transcripts, regulator orders and letters, court records, official statistics, job postings, patents, product ` +
  `documentation and pricing pages) rather than coverage of them; follow the money and the dates; look as hard for ` +
  `evidence AGAINST each explanation as for it; corroborate anything important with a second independent source; ` +
  `note what you could not verify. Use the Atlas tools for what the Atlas already holds (records come with tags like ` +
  `S3, P2, I4, X1 and position codes like 3.5 or B2), the metrics tool for a tracked company's financial series, ` +
  `web_search to find documents and current facts, and web_fetch to read the actual page or document. ` +
  `As you go, keep track of exact passages and figures with their source. When told research is over, call ` +
  `submit_dossier once with the evidence file: every source you will rely on (ref = the exact url you found or ` +
  `read, or an Atlas tag or position code), graded A (primary document or official data), B (established reporting ` +
  `with named sourcing, or the company's own statement), C (single-source or secondhand), D (unverified); a short ` +
  `verbatim quote from each source where you read one (at most 60 words); each piece of evidence in one or two ` +
  `plain sentences with its figures (label, value exactly as the source states it, unit, date) and how it bears on ` +
  `each competing explanation (fit -2 strongly against to 2 strongly for); dated events; the actors; open leads. ` +
  `Public sources only. No allegation of wrongdoing unless a court, regulator or filing states it. Never use an em dash.`;

const DOSSIER_TOOL: Anthropic.Tool = {
  name: 'submit_dossier',
  description: 'Submit the evidence file. Call this only when told research is over.',
  input_schema: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'three to five sentences: what the evidence shows so far, and what it does not' },
      hypotheses: { type: 'array', description: 'the competing explanations, if you were given none', items: { type: 'object', properties: { label: { type: 'string' } } } },
      sources: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            ref: { type: 'string', description: 'the exact url found or read, or an Atlas tag (S3, P2, I4, X1) or position code (3.5, B2)' },
            title: { type: 'string' }, publisher: { type: 'string' },
            type: { type: 'string', enum: ['primary', 'company', 'reporting', 'data', 'research', 'atlas'] },
            grade: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
            date: { type: 'string', description: 'YYYY-MM-DD if known' },
            quote: { type: 'string', description: 'a verbatim passage you read, at most 60 words' },
          },
          required: ['ref', 'title', 'type', 'grade'],
        },
      },
      evidence: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            source_ref: { type: 'string', description: 'the ref of one source above' },
            figures: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'string', description: 'exactly as the source states it' }, unit: { type: 'string' }, date: { type: 'string' } } } },
            bears: { type: 'array', items: { type: 'object', properties: { h: { type: 'string', description: 'h1, h2, ...' }, fit: { type: 'integer', description: '-2 to 2' } } } },
          },
          required: ['text', 'source_ref'],
        },
      },
      timeline: { type: 'array', items: { type: 'object', properties: { date: { type: 'string' }, event: { type: 'string' }, source_ref: { type: 'string' } } } },
      actors: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, role: { type: 'string' }, group: { type: 'string', enum: ['company', 'lab', 'regulator', 'investor', 'person', 'product', 'other'] } } } },
      open_leads: { type: 'array', items: { type: 'string' }, description: 'what a further pass should pursue' },
    },
    required: ['summary', 'sources', 'evidence'],
  },
};

export interface ResearchLegResult {
  dossier: Dossier;
  corpus: CorpusEntry[];
  dropped: string[];
  rounds: number;
  error?: string;
}

async function trackedCompanies(avoid: string[]): Promise<string> {
  const rows = await q<{ slug: string; name: string; tier: string }>(
    `select slug, name, tier::text as tier from intel_companies where active and tier::text <> 'self' order by tier, name`).catch(() => []);
  const bad = avoid.map((a) => a.toLowerCase());
  return rows.filter((r) => !bad.some((b) => r.name.toLowerCase().includes(b))).map((r) => `${r.slug} (${r.name})`).join(', ');
}

function captureServerBlocks(content: Anthropic.ContentBlock[], corpus: Map<string, CorpusEntry>): { searches: number; fetches: number } {
  let searches = 0; let fetches = 0;
  for (const b of content as unknown as Record<string, unknown>[]) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      searches++;
      for (const r of b.content as Record<string, unknown>[]) {
        if (r?.type !== 'web_search_result' || typeof r.url !== 'string') continue;
        const key = normUrl(r.url);
        if (!corpus.has(key)) corpus.set(key, { url: r.url, title: String(r.title ?? ''), publisher: hostOf(r.url) || null, date: null, text: null, kind: 'web_search' });
      }
    } else if (b.type === 'web_fetch_tool_result' && b.content && typeof b.content === 'object') {
      fetches++;
      const c = b.content as Record<string, unknown>;
      const url = typeof c.url === 'string' ? c.url : null;
      if (!url) continue;
      const doc = (c.content ?? {}) as Record<string, unknown>;
      const src = (doc.source ?? {}) as Record<string, unknown>;
      const text = src.type === 'text' && typeof src.data === 'string' ? src.data.slice(0, 40_000) : null;
      corpus.set(normUrl(url), { url, title: String(doc.title ?? corpus.get(normUrl(url))?.title ?? hostOf(url)), publisher: hostOf(url) || null, date: typeof c.retrieved_at === 'string' ? null : null, text, kind: 'web_fetch' });
    }
  }
  return { searches, fetches };
}

function captureToolText(text: string, corpus: Map<string, CorpusEntry>): void {
  for (const m of text.matchAll(/https?:\/\/[^\s)\]>"']+/g)) {
    const url = m[0].replace(/[.,;:]+$/, '');
    const key = normUrl(url);
    if (!corpus.has(key)) corpus.set(key, { url, title: hostOf(url), publisher: hostOf(url) || null, date: null, text: null, kind: 'atlas' });
  }
}

export async function researchLeg(input: {
  plan: PlanPayload;
  prior: Dossier | null;
  priorCorpus: CorpusEntry[];
  steer: SavantSteer;
  model: string;
  weekEnd: string;
  leg: number;
  deadlineAt: number;
  avoidNames: string[];
  codeHrefs: Map<string, string>;
}): Promise<ResearchLegResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  const client = new Anthropic({ apiKey, timeout: 150_000, maxRetries: 1 });
  const caps = claudeCaps(input.model);
  const depth = DEPTH[input.steer.depth] ?? DEPTH.standard;
  const perLegSearches = Math.max(3, Math.round(depth.searches / depth.legs));
  const perLegFetches = Math.max(2, Math.round(depth.fetches / depth.legs));
  const tagger = createTagger({}, 0);
  const corpus = new Map<string, CorpusEntry>(input.priorCorpus.map((c) => [normUrl(c.url), c]));
  const target = input.plan.target ?? input.plan.topic;
  const question = input.plan.key_question ?? input.plan.why;
  const prior = input.prior ?? {
    ...emptyDossier(target, question),
    hypotheses: (input.plan.explanations ?? []).slice(0, 4).map((label, i) => ({ id: `h${i + 1}`, label })),
  };
  const identity = { kind: 'keyholder' as const, keyId: 'savant' };
  const specs = toolSpecs(identity).filter((t) => RESEARCH_TOOLS.includes(t.name));
  const blocked = input.steer.blockDomains;
  const tools = [
    ...specs.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema })),
    { type: 'web_search_20260318', name: 'web_search', max_uses: perLegSearches, ...(blocked.length ? { blocked_domains: blocked } : {}) },
    { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: perLegFetches, max_content_tokens: 16_000, ...(blocked.length ? { blocked_domains: blocked } : {}) },
    DOSSIER_TOOL,
  ] as unknown as Anthropic.Tool[];

  const companies = await trackedCompanies(input.avoidNames);
  const brief = [
    `WEEK ENDING ${input.weekEnd}. RESEARCH PASS ${input.leg} of ${depth.legs}.`,
    `TARGET: ${target}`,
    `KEY QUESTION: ${question}`,
    input.plan.why ? `WHY NOW: ${input.plan.why}` : '',
    'COMPETING EXPLANATIONS (ids for "bears"):', ...prior.hypotheses.map((h) => `- ${h.id}: ${h.label}`),
    input.plan.leads?.length ? `LEADS TO START FROM:\n${input.plan.leads.map((l) => `- ${l}`).join('\n')}` : '',
    input.steer.watchlist.length ? `ON THE DESK'S WATCHLIST: ${input.steer.watchlist.join(', ')}` : '',
    input.steer.preferPrimary ? 'Prefer primary documents over coverage of them; read at least three with web_fetch.' : '',
    input.steer.favorDomains.length ? `LOOK HERE FIRST: ${input.steer.favorDomains.join(', ')}` : '',
    input.avoidNames.length ? `DO NOT RESEARCH OR CITE: ${input.avoidNames.join(', ')}` : '',
    `TRACKED COMPANIES (slugs for the metrics and company tools): ${companies || 'none'}`,
    `BUDGET THIS PASS: about ${depth.rounds} rounds of tool calls, ${perLegSearches} web searches, ${perLegFetches} pages read. Several independent calls may go in one round. Use most of it: corroborate each important fact with a second independent source, read the primary document behind any coverage you rely on, and look for the evidence that would sink each explanation. Always list open leads in the evidence file.`,
    input.prior ? `\nTHE EVIDENCE FILE SO FAR (build on it, do not repeat it; chase the open leads and the gaps):\n${dossierBrief(input.prior, 30_000)}` : '',
  ].filter(Boolean).join('\n');

  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: brief }];
  const stats = { ...prior.stats, legs: prior.stats.legs + 1 };
  const queries = [...prior.queries];
  let rounds = 0;
  let submitted: unknown = null;
  let error: string | undefined;
  const reserve = 70_000;

  const call = async (msgs: Anthropic.MessageParam[], final: boolean): Promise<Anthropic.Message> => {
    const t0 = Date.now();
    const res = await client.messages.create({
      model: input.model,
      // Every round may end in a voluntary submit_dossier, so every round gets
      // room for the whole file (a 12.5k cap cut one off and the empty input
      // was taken as the dossier). Output is billed as generated, not as capped.
      max_tokens: withThinkingHeadroom(input.model, 16_000),
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      tools,
      ...(final ? { tool_choice: caps.forcedTool ? { type: 'tool', name: 'submit_dossier' } : { type: 'auto' } } : {}),
      ...(caps.effort ? { output_config: { effort: 'medium' } } : {}),
      messages: msgs,
    } as unknown as Anthropic.MessageCreateParamsNonStreaming);
    await recordApiCall({ feature: 'savant_research', model: input.model, usage: res.usage as ApiUsage, wallMs: Date.now() - t0, metadata: { week_end: input.weekEnd, leg: `research${input.leg}`, round: rounds, final } });
    const u = res.usage as ApiUsage & { server_tool_use?: { web_search_requests?: number; web_fetch_requests?: number } };
    stats.webSearches += u.server_tool_use?.web_search_requests ?? 0;
    stats.webFetches += u.server_tool_use?.web_fetch_requests ?? 0;
    captureServerBlocks(res.content, corpus);
    return res;
  };

  // A submission counts only when it is complete and carries sources.
  const usable = (x: unknown): boolean => Boolean(x && typeof x === 'object' && Array.isArray((x as { sources?: unknown }).sources) && (x as { sources: unknown[] }).sources.length > 0);
  // Add a user instruction, folding it into a trailing user turn (tool results).
  const say = (text: string) => {
    const last = messages[messages.length - 1];
    if (last?.role === 'user') last.content = [...(typeof last.content === 'string' ? [{ type: 'text' as const, text: last.content }] : last.content), { type: 'text', text }];
    else messages.push({ role: 'user', content: text });
  };
  let cutOff = false;

  try {
    for (let round = 1; round <= depth.rounds; round++) {
      if (Date.now() > input.deadlineAt - reserve) break;
      rounds = round;
      const res = await call(messages, false);
      const uses = res.content.filter((c): c is Anthropic.ToolUseBlock => c.type === 'tool_use');
      const sub = uses.find((u) => u.name === 'submit_dossier');
      if (sub) {
        // A cut-off or empty submission is dropped with its turn (its other
        // tool calls would need results); the final call below asks again.
        if (res.stop_reason !== 'max_tokens' && usable(sub.input)) { submitted = sub.input; break; }
        cutOff = res.stop_reason === 'max_tokens';
        break;
      }
      messages.push({ role: 'assistant', content: res.content as unknown as Anthropic.ContentBlockParam[] });
      if (res.stop_reason === 'pause_turn') continue;
      if (!uses.length) break;
      const results = await Promise.all(uses.map(async (u): Promise<Anthropic.ToolResultBlockParam> => {
        stats.toolCalls++;
        const inp = (u.input ?? {}) as Record<string, unknown>;
        queries.push({ tool: u.name, query: String(inp.query ?? inp.id ?? inp.company ?? inp.topic ?? '').slice(0, 160), leg: input.leg, round });
        try {
          const r = await runTool(u.name, u.input, { identity, tagger });
          captureToolText(r.text, corpus);
          return { type: 'tool_result', tool_use_id: u.id, content: r.text.slice(0, 12_000), ...(r.isError ? { is_error: true } : {}) };
        } catch (e) {
          return { type: 'tool_result', tool_use_id: u.id, content: `Tool error: ${(e as Error).message.slice(0, 200)}`, is_error: true };
        }
      }));
      messages.push({ role: 'user', content: results });
    }

    if (!submitted) {
      say(cutOff
        ? 'Your evidence file was cut off. Research time is up: call submit_dossier now with the complete file, more concisely (quotes under 40 words, one or two sentences per piece of evidence, at most 30 sources).'
        : 'Research time is up for this pass. Call submit_dossier now with the complete evidence file, from everything gathered above.');
      let fin = await call(messages, true);
      let sub = fin.content.find((c): c is Anthropic.ToolUseBlock => c.type === 'tool_use' && c.name === 'submit_dossier');
      if (!(sub && fin.stop_reason !== 'max_tokens' && usable(sub.input))) {
        if (!sub) messages.push({ role: 'assistant', content: fin.content as unknown as Anthropic.ContentBlockParam[] });
        say(sub ? 'That evidence file was cut off or had no sources. Call submit_dossier again with a shorter, complete file.' : 'Call submit_dossier now.');
        fin = await call(messages, true);
        sub = fin.content.find((c): c is Anthropic.ToolUseBlock => c.type === 'tool_use' && c.name === 'submit_dossier');
      }
      submitted = sub && fin.stop_reason !== 'max_tokens' && usable(sub.input) ? sub.input : null;
      if (!submitted) error = `no usable evidence file returned (${fin.stop_reason}${sub ? ', submitted without sources' : ''})`;
    }
  } catch (e) {
    error = (e as Error).message.slice(0, 300);
  }

  // Atlas records the tools showed: tag -> href, so a source may cite S3 or I4.
  const tagHrefs = await resolveTagHrefs(tagger.refs()).catch(() => new Map<string, string>());
  for (const r of tagger.refs()) {
    if (r.tag.startsWith('H') && r.id.includes('|')) tagHrefs.set(r.tag, r.id.split('|').slice(1).join('|'));
  }
  for (const [tag, href] of tagHrefs) corpus.set(`atlas:${tag}`, { url: href, title: tag, publisher: href.startsWith('/') ? 'The AI Atlas' : hostOf(href), date: null, text: null, kind: 'atlas' });

  const { dossier, dropped } = submitted
    ? ingestDossier(submitted, { prior, corpus, tagHrefs, codeHrefs: input.codeHrefs, blockDomains: blocked, target, question, leg: input.leg })
    : { dossier: prior, dropped: [] as string[] };
  dossier.stats = { ...stats, rounds: stats.rounds + rounds };
  dossier.queries = queries.slice(-120);
  return { dossier, corpus: [...corpus.values()].slice(-400), dropped, rounds, ...(error ? { error } : {}) };
}
