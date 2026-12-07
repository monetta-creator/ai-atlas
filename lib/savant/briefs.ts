import { routedStructured } from '../model-route';
import { deDash } from './story-core';
import type { IssueBrief } from './story-types';
import type { SavantPack } from './types';

// Savant 2's "Also this week" (2026-12-06): the old six departments cut to a
// handful of short briefs on the briefs model (Haiku by default). Each brief
// is one item that matters to the reader, 40 to 90 words, linked with the
// exact urls the pack carries; a link to anything else is unwrapped.

const SYSTEM =
  `You are Savant, writing "Also this week": three to six short briefs for readers leading AI adoption in large ` +
  `regulated financial institutions. Pick only what a reader would be sorry to miss: a regulator's move, a ` +
  `research result that changes a view, a vendor release that changes what is possible, a shift in the evidence. ` +
  `Each brief: a title that states the news in under ten words, then 40 to 90 words of plain markdown saying what ` +
  `happened and why it matters, with one or two links on natural phrases using the EXACT url or href given. Never ` +
  `invent a fact, a figure or a link. Never write internal words like signal, evidence row, claim, argument map, ` +
  `lens, or a position code. Never use an em dash; use a comma or a colon.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    briefs: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: ['map', 'regulation', 'research', 'tools', 'other'] },
          title: { type: 'string' },
          md: { type: 'string' },
        },
        required: ['kind', 'title', 'md'],
      },
    },
  },
  required: ['briefs'],
};

export function gateMdLinks(md: string, hrefs: Set<string>): string {
  return md.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, href: string) =>
    hrefs.has(href) || hrefs.has(href.replace(/[?#].*$/, '')) ? `[${text}](${href})` : text);
}

const line = (title: string, href: string | null | undefined, extra?: string | null) => `- "${title}"${href ? ` ${href}` : ''}${extra ? ` (${extra})` : ''}`;

export async function writeBriefs(pack: SavantPack, input: { model: string; allow: Set<string>; avoid: string[]; exclude: string; excludeUrls?: Set<string> }): Promise<IssueBrief[]> {
  const avoid = input.avoid.map((a) => a.toLowerCase()).filter(Boolean);
  const ok = (s: string) => !avoid.some((a) => s.toLowerCase().includes(a));
  const m = pack.moved;
  const user = [
    `WEEK ENDING ${pack.weekEnd}. This week's lead investigation: ${input.exclude}. Never brief anything it covers (the same company, rule, product or event); pick other news.`,
    '',
    'POSITIONS THAT GAINED THE MOST EVIDENCE (statement, href, for/against):',
    ...(m.topClaims.length ? m.topClaims.slice(0, 6).map((c) => `- "${c.statement}" ${c.href} (${c.supports} for, ${c.contradicts} against)`) : ['- none']),
    'NOTABLE DEVELOPMENTS:',
    ...m.signals.filter((s) => ok(s.title)).slice(0, 12).map((s) => line(s.title, s.href ?? s.url, s.lens)),
    '',
    'REGULATION AND POLICY:',
    ...(pack.regulation.length ? pack.regulation.filter((r) => ok(r.title)).slice(0, 10).map((r) => line(r.title, r.href ?? r.url, r.date)) : ['- none']),
    '',
    'RESEARCH:',
    ...(pack.research.length ? pack.research.slice(0, 8).map((p) => `- "${p.title}" ${p.href}: ${p.finding ?? p.whoCares ?? ''}`) : ['- none']),
    '',
    'TOOLS AND RELEASES:',
    ...pack.tools.entrants.slice(0, 6).map((t) => `- ${t.name} ${t.href}: ${t.oneLiner ?? ''}`),
    ...pack.tools.releases.slice(0, 8).map((r) => `- ${r.productName}: "${r.title}" ${r.url ?? r.productHref} (${r.kind}, ${r.date})`),
    '',
    'COMING UP:',
    ...(pack.ahead.length ? pack.ahead.slice(0, 6).map((a) => `- ${a.date}: ${a.what} ${a.href ?? a.url ?? ''}`) : ['- none']),
  ].join('\n');
  const out = await routedStructured<{ briefs?: { kind: string; title: string; md: string }[] }>({
    model: input.model,
    system: SYSTEM,
    user,
    toolName: 'submit_briefs',
    toolDescription: 'Return three to six short briefs.',
    schema: SCHEMA,
    maxTokens: 2500,
    timeoutMs: 120_000,
    feature: 'savant_briefs',
    metadata: { week_end: pack.weekEnd, leg: 'briefs' },
  });
  const kinds = ['map', 'regulation', 'research', 'tools', 'other'] as const;
  return (out.briefs ?? [])
    .map((b) => ({
      kind: kinds.find((k) => k === b.kind) ?? 'other',
      title: deDash(String(b.title ?? '')).trim().slice(0, 120),
      md: gateMdLinks(deDash(String(b.md ?? '')).replace(/<[^>]+>/g, '').trim(), input.allow).slice(0, 900),
    }))
    .filter((b) => b.title && b.md && ok(`${b.title} ${b.md}`))
    // A brief that links a source the lead story cites is the lead again.
    .filter((b) => ![...b.md.matchAll(/\]\(([^)\s]+)\)/g)].some((m) => input.excludeUrls?.has(m[1])))
    .slice(0, 6);
}
