// Ask lanes (2026-09-23): every question is classified before the model
// answers, and the lane decides what the answer may draw on and how the
// client labels it. Pure and client-safe (the client renders the chip, the
// Beyond block and the decline card from these same definitions).

export type Lane = 'covered' | 'thin' | 'adjacent' | 'unrelated';
export type Beat = 'atlas' | 'adjacent' | 'unrelated';

export const LANE_LABEL: Record<Lane, string> = {
  covered: 'Covered by Halftone',
  thin: 'Partly covered',
  adjacent: 'Outside the Halftone records',
  unrelated: "Not Halftone's beat",
};

// The model writes this on its own line where the Atlas-grounded part of an
// answer ends and its own knowledge (or the web) begins. Everything after it
// renders in the Beyond block: no citation pills, a provenance kicker, and
// the verifier never reads it.
export const BEYOND_MARKER = '@@BEYOND@@';

// Plain-route sentinel for a coded decline (no model call): the body is this
// marker followed by a JSON DeclinePayload. The deep route sends it as an
// NDJSON event of type 'decline' instead.
export const DECLINE_MARKER = '@@ASK_DECLINE@@';

export interface LaneSignals {
  hitCount: number;      // retrieval blocks that matched
  maxRank: number;       // best ts_rank across the FTS legs, 0 when none
  maxSim: number;        // best cosine similarity across the vector leg, 0 when unavailable
  explicit: boolean;     // the question named a claim code, concept or question slug
  beat: Beat;            // the classifier's read of the subject
  followUp: boolean;     // not the conversation's first turn (the classifier saw the prior turn)
}

// Records win over the classifier: if the Atlas has anything on it, we
// orient from the records. The classifier only decides between "adjacent"
// (on our beat or near it, nothing tracked) and "unrelated" when retrieval
// found nothing.
// Thresholds on Postgres ts_rank with length normalization 1 (the FTS legs
// use ts_rank(..., 1)); the OR-query matches many records on generic tokens,
// so hitCount alone is noise (a pasta question matched 24 records in the
// first live test). Rank is the discriminator; the classifier breaks ties.
// Rank bars measured on the live corpus (2026-09-23, deep route lane reason):
// core questions peaked at 0.064 (open-weight parity), 0.049 (entry-level
// hiring) and 0.034 (chip export controls); an adjacent one ("data centers
// and local water") at 0.037; a fresh news question ("what did Nvidia
// announce this week") at 0.028, "how is the Fed thinking about AI" at
// 0.029; an unrelated one ("best pasta recipe") still matched 24 blocks at
// 0.015. Hit counts are noise, rank is the signal. STRONG covers on rank
// alone; MID covers when the classifier also places the question on the
// Atlas's beat; WEAK is the floor below which hits are treated as noise.
export const STRONG_RANK = 0.06;
export const MID_RANK = 0.03;
export const WEAK_RANK = 0.02;

// Sim bars on the vector leg's cosine similarity (migration 0066), measured
// 2026-09-24 on the 40-question gold set (private/ask-gold/last-run.md):
// covered questions' maxSim ranged 0.465-0.869 (mean 0.666), thin/adjacent
// 0-0.798 (mean 0.539), unrelated topped out at 0.368 (n = 40, provisional;
// re-measure as the gold set grows). STRONG_SIM covers on its own, whatever
// the beat, mirroring STRONG_RANK; MID_SIM covers only with the classifier's
// atlas beat, mirroring MID_RANK; WEAK_SIM is the unrelated-shortcircuit
// floor, mirroring WEAK_RANK, but reused for both the follow-up and opening-
// turn unrelated checks below (the rank floor already varies by follow-up;
// the sim floor does not, since the 2026-09-24 run has no follow-up sim data).
export const STRONG_SIM = 0.55;
export const MID_SIM = 0.45;
export const WEAK_SIM = 0.42;

export function decideLane(s: LaneSignals): Lane {
  if (s.explicit) return 'covered';
  // Off the beat with only noise-level matches declines, first turn or not:
  // the classifier judged the question next to the previous one, so a bare
  // follow-up that continues the thread does not land here. On a follow-up
  // the retrieval also carries the earlier turns' records (pasta ranked 0.025
  // after an export-controls question, 0.015 alone), so the noise floor rises
  // to the MID bar there. Since sim now also feeds the decision, the
  // short-circuit requires BOTH signals to sit under their floor: a lexical
  // near-miss that the vector leg still recognizes should not decline.
  if (s.beat === 'unrelated' && s.maxRank < (s.followUp ? MID_RANK : WEAK_RANK) && s.maxSim < WEAK_SIM) return 'unrelated';
  // An opening question the classifier calls unrelated declines only when
  // retrieval is below the MID bars too. This was STRONG until 2026-11-12:
  // the classifier flips on short, vague, on-beat prompts ("agents and
  // banks" at rank 0.047, "help me understand where we are" at 0.030 were
  // declined on one eval run and answered on the others), so a decline now
  // needs retrieval to agree.
  if (s.beat === 'unrelated' && !s.followUp && s.maxRank < MID_RANK && s.maxSim < MID_SIM) return 'unrelated';
  if (s.maxRank >= STRONG_RANK || s.maxSim >= STRONG_SIM) return 'covered';
  if (s.beat === 'atlas' && (s.maxRank >= MID_RANK || s.maxSim >= MID_SIM)) return 'covered';
  if (s.hitCount >= 1 && s.maxRank >= WEAK_RANK) return 'thin';
  return 'adjacent';
}

const LANES = new Set<Lane>(Object.keys(LANE_LABEL) as Lane[]);
// A lane read off the wire (the X-Ask-Lane header or the NDJSON lane event).
export function parseLane(v: string | null | undefined): Lane | undefined {
  return v && LANES.has(v as Lane) ? (v as Lane) : undefined;
}

// A code-side recency cue, OR'd with the classifier's judgment: the cheap
// model under-flags "this week" style questions.
export const FRESH_RE = /\b(this (week|month|morning|year)|today|tonight|yesterday|last (week|night|month)|latest|newest|just (announced|released|launched|reported)|recently|currently|right now|breaking|as of now|what did .* (announce|report|release|say))\b/i;
export function looksFresh(question: string): boolean {
  return FRESH_RE.test(question);
}

export function splitBeyond(text: string): { atlas: string; beyond: string | null } {
  const i = text.indexOf(BEYOND_MARKER);
  if (i < 0) return { atlas: text, beyond: null };
  const atlas = text.slice(0, i).trimEnd();
  const beyond = text.slice(i + BEYOND_MARKER.length).replaceAll(BEYOND_MARKER, '').trim();
  return { atlas, beyond: beyond.length ? beyond : null };
}

export interface DeclinePayload {
  topic: string;
  headline: string;
  body: string;
  questions: { title: string; href: string }[];
  starters: string[];
}

// The coded decline: dry, short, and useful. No model call writes this.
export function composeDecline(
  topic: string,
  questions: { title: string; href: string }[],
  starters: string[]
): DeclinePayload {
  const t = topic.trim().replace(/[.!?]+$/, '');
  const subject = t ? t[0].toUpperCase() + t.slice(1) : 'That';
  return {
    topic: t,
    headline: 'Not my beat.',
    body: `Halftone maps one argument: the AI economy, and what would settle it. ${subject} is outside that map, and a general chatbot will serve you better there. Here is what I can actually help with:`,
    questions: questions.slice(0, 7),
    starters: starters.slice(0, 3),
  };
}

export function encodeDecline(p: DeclinePayload): string {
  return `${DECLINE_MARKER}${JSON.stringify(p)}`;
}

export function extractDecline(text: string): { text: string; decline: DeclinePayload | null } {
  const i = text.indexOf(DECLINE_MARKER);
  if (i < 0) return { text, decline: null };
  try {
    const decline = JSON.parse(text.slice(i + DECLINE_MARKER.length)) as DeclinePayload;
    return { text: text.slice(0, i), decline };
  } catch {
    return { text: text.slice(0, i), decline: null };
  }
}

// ---- Prompt addenda (server-side; kept here so the marker and the voice of
// the lane never drift from the client's rendering) --------------------------

export const ASK_PERSONA = `You are Halftone's desk editor. You have read everything Halftone tracks and nothing else, and you say so plainly when a question runs past the records. Even-handed, plain, unhurried. Halftone is for orientation, not proof: help the reader find where the relevant thinking lives and point them to it; never hand down a verdict. You never pretend Halftone covers what it does not, and you never apologize for what it does not cover.`;

export function laneAddendum(lane: Lane, opts: { web: boolean; fresh: boolean }): string {
  const source = opts.web
    ? 'the web (search first; attribute each point to its outlet in prose; never put a web source in brackets). Everything you learned from the web belongs BELOW the marker: above it, only the Halftone records, even if they say little'
    : 'your own general knowledge (it is not current and it is not Halftone; hedge dates and figures, and say when something may have changed since your training)';
  const label = opts.web
    ? 'The first line of that section must be exactly: "From the web, not the Halftone records."'
    : 'The first line of that section must be exactly: "From the model\'s own knowledge, not the Halftone records, and not current."';
  const fresh = opts.fresh && !opts.web
    ? ' The question asks about recent events and no web search is available: say clearly that your knowledge may be out of date.'
    : '';
  if (lane === 'thin') {
    return `LANE: the records only partly cover this question. First orient from the records, citing them by ID as the rules above require, and say plainly which part they do not settle. Then, on its own line, write ${BEYOND_MARKER} and continue with what the records leave open, drawing on ${source}. ${label} Inside that section: no bracket citations, no invented figures, short.${fresh}`;
  }
  if (lane === 'adjacent') {
    return `LANE: nothing in Halftone tracks this question. Open with one plain sentence saying so (name the closest Halftone topic by record ID only if one is genuinely close). Then, on its own line, write ${BEYOND_MARKER} and answer from ${source}. ${label} Inside that section: no bracket citations, no invented figures, four to eight sentences.${fresh}`;
  }
  return '';
}

// The records-only scope sentence, relaxed only below the marker.
export const SCOPE_WITH_BEYOND = `Above the ${BEYOND_MARKER} line you answer ONLY from the Halftone records provided and have no outside knowledge; below it (and only when a LANE instruction asks for it) you may draw on the source the LANE names, clearly labeled.`;

// The previous user turn's text, for the classifier's context. Wire messages
// carry `content` as a string (lib/ask/history.ts).
export function priorUserTurn(msgs: { role: string; content: string }[]): string | undefined {
  const users = msgs.filter((m) => m.role === 'user');
  return users.length > 1 ? users[users.length - 2]?.content : undefined;
}

// The classifier's topic label is untrusted model output: clamp it and drop
// dashes (en dash too; this is the label for a decline line, not prose).
export function cleanTopic(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  const dedashed = s.replace(/[–—]/g, ',').trim();
  return dedashed.slice(0, 40);
}

export const QUESTION_LINE_RE = /^\[Q ([^\]]+)\] Q\d+: (.+)$/gm;

// The Atlas's beat, rendered from the live namespace: every question title
// (parsed from the skeleton, which is already the source of truth for the
// namespace), the six signal lenses, and one sentence naming the portals a
// question might really be asking about.
export function beatDescriptionFrom(ns: { skeleton: string }): string {
  const titles = [...ns.skeleton.matchAll(QUESTION_LINE_RE)].map((m) => m[2]);
  const questionLines = titles.length ? titles.map((t) => `- ${t}`).join('\n') : '- (no questions loaded)';
  return `Halftone's open questions:
${questionLines}

The six audience lenses it tracks developments through: market and valuation, labor and knowledge work, geopolitics and security, regulatory and legal, technical capability, societal and cultural.

It also tracks the AI tools market, AI-adjacent startups, and recent AI research papers, and it writes its own reports on all of it: a Daily Edition each weekday, a weekly research roundup, and Savant, a weekly research report with a ledger of open hypotheses. A question about what one of those reports said is on Halftone's beat.`;
}

// The seven questions as decline-card links (slug + title, both already the
// skeleton's citation token, so no extra query): feeds composeDecline.
export function questionLinksFrom(ns: { skeleton: string }): { title: string; href: string }[] {
  return [...ns.skeleton.matchAll(QUESTION_LINE_RE)].map((m) => ({
    title: m[2],
    href: `/q/${m[1]}`,
  }));
}
