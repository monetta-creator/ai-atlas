import { routedStructured } from '../model-route';
import { deDash, dropSentencesNaming } from './story-core';
import { gateMdLinks } from './briefs';
import { addWeeks } from './plan';
import type { Dossier } from './dossier-core';
import type { Hypothesis, HypothesisReading, SavantPack } from './types';

// Savant 2's ledger leg (2026-12-06), on the readings model (Haiku by
// default). Every open hypothesis posed before this week gets this week's
// reading: strengthened, weakened or unchanged, and whether the week's
// evidence actually moved it (the issue shows the moved ones first). At its
// horizon (horizon_week, or posed week + the panel's horizon for hypotheses
// posed before horizons existed) a hypothesis must be closed with a verdict
// or retired with a reason, so the ledger cannot fill with forever-open
// questions. A hypothesis framed around a single reader organization is
// retired without a model call: Savant no longer writes for one reader.

const SYSTEM =
  `You are Savant, keeping a ledger of falsifiable hypotheses about the AI economy. For each open hypothesis, ` +
  `read this week's evidence and say what it did: strengthened, weakened or unchanged; moved = true only when ` +
  `specific evidence this week bears on it directly. The note is two or three plain sentences saying which ` +
  `evidence and why, with links on natural phrases using the EXACT urls or hrefs given; "unchanged" notes may be ` +
  `one sentence. A hypothesis marked AT HORIZON must be resolved: "closed" with a one-sentence verdict when the ` +
  `record now settles it either way (say which way), or "retired" with a one-sentence reason when the public ` +
  `record cannot settle it. Leaving a hypothesis at its horizon open is not an option. Do not resolve one that is ` +
  `not at its horizon unless the record has plainly settled ` +
  `it. Never invent evidence or links. Never use an em dash.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    readings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          direction: { type: 'string', enum: ['strengthened', 'weakened', 'unchanged'] },
          moved: { type: 'boolean' },
          note_md: { type: 'string' },
          resolution: { type: 'string', enum: ['', 'closed', 'retired'] },
          verdict: { type: 'string', description: 'the one-sentence verdict or retirement reason; empty when not resolved' },
        },
        required: ['id', 'direction', 'moved', 'note_md', 'resolution', 'verdict'],
      },
    },
  },
  required: ['readings'],
};

export const horizonOf = (h: Hypothesis, horizonWeeks: number): string => h.horizon_week ?? addWeeks(h.posed_week, horizonWeeks);

// Statements posed before 2026-12-06 were stored cut at 400 characters,
// sometimes mid-word; a statement that does not end like a sentence gets an
// ellipsis when printed.
export const printable = (statement: string): string => (/[.?!)"'\u201D\u2019…]$/.test(statement.trim()) ? statement.trim() : `${statement.trim()}…`);

export async function readHypotheses(input: {
  pack: SavantPack;
  dossier: Dossier | null;
  open: Hypothesis[];
  model: string;
  horizonWeeks: number;
  allow: Set<string>;
  retireNames: string[];          // a statement naming one of these is retired (the reader-organization framing)
  budgetOk: boolean;
}): Promise<HypothesisReading[]> {
  const { pack } = input;
  const weekEnd = pack.weekEnd;
  const names = input.retireNames.map((n) => n.toLowerCase()).filter((n) => n.length >= 3);
  const out: HypothesisReading[] = [];
  const toRead: Hypothesis[] = [];
  for (const h of input.open) {
    if (h.posed_week >= weekEnd) continue;
    const horizon = horizonOf(h, input.horizonWeeks);
    if (names.some((n) => h.statement.toLowerCase().includes(n))) {
      const note = 'Retired: Savant no longer frames its work around a single reader organization.';
      out.push({ id: h.id, statement: printable(h.statement), posedWeek: h.posed_week, direction: 'retired', note, html: `<p>${note}</p>`, verdict: null, horizon, moved: false });
    } else toRead.push(h);
  }

  const atHorizon = (h: Hypothesis) => horizonOf(h, input.horizonWeeks) <= weekEnd;
  const fallback = (h: Hypothesis): HypothesisReading => atHorizon(h)
    ? { id: h.id, statement: printable(h.statement), posedWeek: h.posed_week, direction: 'retired', note: 'Retired at its horizon: the desk could not read it this week.', html: '<p>Retired at its horizon: the desk could not read it this week.</p>', verdict: 'Retired at its horizon without a reading.', horizon: horizonOf(h, input.horizonWeeks), moved: false }
    : { id: h.id, statement: printable(h.statement), posedWeek: h.posed_week, direction: 'unchanged', note: 'Not read this week.', html: '<p>Not read this week.</p>', verdict: null, horizon: horizonOf(h, input.horizonWeeks), moved: false };
  if (!toRead.length) return out;
  if (!input.budgetOk) return [...out, ...toRead.map(fallback)];

  const d = input.dossier;
  const evidence = [
    ...(d ? d.sources.slice(0, 40).map((s) => {
      const ev = d.evidence.filter((e) => e.source === s.id).slice(0, 2).map((e) => e.text).join(' ');
      return `- ${s.title}${s.publisher ? ` (${s.publisher})` : ''} ${s.url}: ${ev || s.quote || ''}`.slice(0, 500);
    }) : []),
    ...pack.moved.signals.slice(0, 20).map((s) => `- ${s.title} ${s.href ?? s.url ?? ''}`),
    ...pack.regulation.slice(0, 10).map((r) => `- ${r.title} ${r.href ?? r.url ?? ''}`),
    ...pack.notebook.connections.slice(0, 15).map((c) => `- ${c.record.title} ${c.record.href ?? c.record.url ?? ''}`),
  ];
  const allow = new Set([...input.allow, ...(d ? d.sources.map((s) => s.url) : [])]);
  const user = [
    `WEEK ENDING ${weekEnd}.`,
    '',
    'OPEN HYPOTHESES:',
    ...toRead.map((h) => {
      const last = h.updates.at(-1);
      return `- id ${h.id} (posed ${h.posed_week}, horizon ${horizonOf(h, input.horizonWeeks)}${atHorizon(h) ? ', AT HORIZON: resolve it' : ''}): ${h.statement}\n  settles it: ${h.what_would_settle.join('; ')}${last ? `\n  last reading (${last.week}, ${last.direction}): ${last.note.slice(0, 240)}` : ''}`;
    }),
    '',
    "THIS WEEK'S EVIDENCE:",
    ...(evidence.length ? evidence : ['- nothing new']),
  ].join('\n');

  let raw: { readings?: { id: string; direction: string; moved: boolean; note_md: string; resolution: string; verdict: string }[] } = {};
  try {
    raw = await routedStructured({
      model: input.model,
      system: SYSTEM,
      user,
      toolName: 'submit_readings',
      toolDescription: 'Return one reading per open hypothesis.',
      schema: SCHEMA,
      maxTokens: 4000,
      timeoutMs: 150_000,
      feature: 'savant_readings',
      metadata: { week_end: weekEnd, leg: 'readings' },
    });
  } catch {
    return [...out, ...toRead.map(fallback)];
  }
  const byId = new Map((raw.readings ?? []).map((r) => [String(r.id), r]));
  for (const h of toRead) {
    const r = byId.get(h.id);
    if (!r) { out.push(fallback(h)); continue; }
    const forced = atHorizon(h) && r.resolution !== 'closed' && r.resolution !== 'retired';
    const note = forced
      ? 'Retired at its horizon: the public record did not settle it by the date set.'
      : dropSentencesNaming(gateMdLinks(deDash(String(r.note_md ?? '')).trim(), allow), input.retireNames).slice(0, 900) || 'No new evidence this week bears on it directly.';
    const verdict = forced ? null : dropSentencesNaming(deDash(String(r.verdict ?? '')).trim(), input.retireNames).slice(0, 400) || null;
    const resolution = r.resolution === 'closed' || r.resolution === 'retired' ? r.resolution : forced ? 'retired' : '';
    const direction = resolution === 'closed' ? 'closed' : resolution === 'retired' ? 'retired'
      : r.direction === 'strengthened' || r.direction === 'weakened' ? r.direction : 'unchanged';
    out.push({
      id: h.id, statement: printable(h.statement), posedWeek: h.posed_week, direction, note, html: '',
      verdict: resolution && !forced ? verdict : null,
      horizon: horizonOf(h, input.horizonWeeks),
      moved: Boolean(r.moved) && (direction === 'strengthened' || direction === 'weakened' || direction === 'closed'),
    });
  }
  return out;
}
