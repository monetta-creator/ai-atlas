// Savant's control panel model (2026-12-06): the tasks Savant runs each
// week, which model does each, what each costs, and the steering controls.
// Dependency-free and client-safe (the panel imports it for live estimates;
// the engine imports it for defaults; plain-Node tests load it).
//
// Principle (the maintainer, 2026-12-06): the cheapest capable model for routine
// work, an expensive one only where it buys the most (choosing the target,
// writing, the standards edit). Steering is advisory: Savant reads every
// control and still decides; nothing here gates the agent.

export type SavantTask = 'plan' | 'research' | 'write' | 'editor' | 'briefs' | 'readings' | 'note';

export interface TaskInfo {
  key: SavantTask;
  label: string;
  what: string;               // one line for the panel
  leverage: 'high' | 'routine';
  anthropicOnly: boolean;     // tool use with server web search / fetch, or adaptive-thinking story writing
  features: string[];         // ai_cost_log feature slugs this task writes (for the actual-cost history)
  // Tokens per issue at depth "standard", measured on the 2026-12-06 dry run
  // of the Dec 4 week (thinking included in output; the research leg's web
  // results arrive as cache reads). The panel shows real history beside them.
  profile: { calls: number; input: number; cacheRead: number; output: number; webSearches?: number };
  scalesWithDepth?: boolean;
}

export const TASKS: TaskInfo[] = [
  { key: 'plan', label: 'Choose the investigation', what: 'Monday: picks the target and the key question from the notebook, your watchlist and questions.', leverage: 'high', anthropicOnly: false, features: ['savant_plan'], profile: { calls: 1, input: 3_500, cacheRead: 700, output: 3_500 } },
  { key: 'research', label: 'Research and evidence file', what: 'Friday: searches the Atlas and the web, reads primary documents, builds the graded evidence file.', leverage: 'routine', anthropicOnly: true, features: ['savant_research', 'savant_lead'], profile: { calls: 6, input: 2_500, cacheRead: 560_000, output: 23_000, webSearches: 6 }, scalesWithDepth: true },
  { key: 'write', label: 'Analysis and story', what: 'Weighs the competing explanations, states the judgments, writes the story and picks its exhibits.', leverage: 'high', anthropicOnly: true, features: ['savant_write', 'savant_revise'], profile: { calls: 2, input: 19_000, cacheRead: 0, output: 22_500 } },
  { key: 'editor', label: 'Standards editor', what: 'Checks sourcing, numbers, fairness and anything that reads as an allegation; orders the revision.', leverage: 'high', anthropicOnly: false, features: ['savant_editor'], profile: { calls: 1, input: 17_000, cacheRead: 0, output: 2_100 } },
  { key: 'briefs', label: 'Also this week', what: 'Short briefs on what moved, regulation and research.', leverage: 'routine', anthropicOnly: false, features: ['savant_briefs', 'savant_sections'], profile: { calls: 1, input: 5_500, cacheRead: 300, output: 1_300 } },
  { key: 'readings', label: 'Hypothesis ledger', what: 'Reads the open hypotheses against the week; closes or retires those at their horizon.', leverage: 'routine', anthropicOnly: false, features: ['savant_readings'], profile: { calls: 1, input: 9_700, cacheRead: 400, output: 1_300 } },
  { key: 'note', label: 'Daily notebook note', what: 'Weekdays: a short diary of what the notebook caught.', leverage: 'routine', anthropicOnly: false, features: ['savant_note'], profile: { calls: 5, input: 10_000, cacheRead: 0, output: 1_200 } },
];

export const DEFAULT_MODELS: Record<SavantTask, string> = {
  plan: 'claude-opus-5-5',
  research: 'claude-haiku-5-5',
  write: 'claude-opus-5-5',
  editor: 'claude-sonnet-5-5',
  briefs: 'claude-haiku-5-5',
  readings: 'claude-haiku-5-5',
  note: 'claude-haiku-5-5',
};

// One-click mixes for the panel. Frugal keeps every task on the cheapest
// capable model; Max puts the strongest model on everything that reasons.
export const MODEL_PRESETS: { key: string; label: string; what: string; models: Record<SavantTask, string> }[] = [
  { key: 'frugal', label: 'Frugal', what: 'Haiku everywhere, Sonnet writes.', models: { plan: 'claude-sonnet-5-5', research: 'claude-haiku-5-5', write: 'claude-sonnet-5-5', editor: 'claude-haiku-5-5', briefs: 'claude-haiku-5-5', readings: 'claude-haiku-5-5', note: 'claude-haiku-5-5' } },
  { key: 'balanced', label: 'Balanced', what: 'Opus chooses and writes, Sonnet edits, Haiku does the legwork.', models: DEFAULT_MODELS },
  { key: 'deep', label: 'Deep research', what: 'Balanced, with Sonnet doing the research and Opus editing.', models: { ...DEFAULT_MODELS, research: 'claude-sonnet-5-5', editor: 'claude-opus-5-5' } },
  { key: 'max', label: 'Maximum', what: 'Opus on everything that reasons.', models: { plan: 'claude-opus-5-5', research: 'claude-opus-5-5', write: 'claude-opus-5-5', editor: 'claude-opus-5-5', briefs: 'claude-sonnet-5-5', readings: 'claude-sonnet-5-5', note: 'claude-haiku-5-5' } },
];

// The models the panel offers. Anthropic-only tasks show only Anthropic
// models; the rest also offer the open-weight models on OpenRouter.
export interface ModelChoice { id: string; label: string; anthropic: boolean; note: string }
export const MODEL_CHOICES: ModelChoice[] = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', anthropic: true, note: 'fastest and cheapest Claude' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', anthropic: true, note: 'strong all-rounder' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', anthropic: true, note: 'strongest reasoning and writing' },
  { id: 'claude-fable-5-1', label: 'Claude Fable 5.1', anthropic: true, note: 'frontier, most expensive' },
  { id: 'deepseek/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', anthropic: false, note: 'open-weight, very cheap' },
  { id: 'deepseek/deepseek-v4-pro', label: 'DeepSeek V4 Pro', anthropic: false, note: 'open-weight reasoning' },
  { id: 'z-ai/glm-5.3', label: 'GLM-5.3', anthropic: false, note: 'open-weight reasoning' },
  { id: 'moonshotai/kimi-k3.1-pro', label: 'Kimi K3.1 Pro', anthropic: false, note: 'open-weight frontier contender' },
];

export function choicesFor(task: SavantTask): ModelChoice[] {
  const t = TASKS.find((x) => x.key === task);
  return t?.anthropicOnly ? MODEL_CHOICES.filter((m) => m.anthropic) : MODEL_CHOICES;
}

// Resolved picks: a stored value that is not offered for the task (an old
// id, a non-Anthropic model on an Anthropic-only task) falls back to the default.
export function resolveModels(stored: Partial<Record<string, unknown>> | null | undefined): Record<SavantTask, string> {
  const out = { ...DEFAULT_MODELS };
  for (const t of TASKS) {
    const v = stored?.[t.key];
    if (typeof v === 'string' && choicesFor(t.key).some((m) => m.id === v)) out[t.key] = v;
  }
  return out;
}

// ---------------------------------------------------------------- steering

export type Depth = 'scan' | 'standard' | 'deep' | 'max';
export const DEPTH: Record<Depth, { label: string; what: string; legs: number; rounds: number; searches: number; fetches: number; factor: number }> = {
  scan: { label: 'Scan', what: 'A quick pass: a few searches, two documents.', legs: 1, rounds: 8, searches: 5, fetches: 3, factor: 0.5 },
  standard: { label: 'Standard', what: 'About 20 tool calls, a handful of documents read.', legs: 1, rounds: 14, searches: 10, fetches: 6, factor: 1 },
  deep: { label: 'Deep', what: 'Two research passes; follows leads from the first.', legs: 2, rounds: 14, searches: 16, fetches: 10, factor: 2 },
  max: { label: 'Maximum', what: 'Three passes; for a story that needs the documents.', legs: 3, rounds: 16, searches: 24, fetches: 16, factor: 3.2 },
};

export type Visual = 'light' | 'rich' | 'max';

export interface SavantSteer {
  watchlist: string[];      // companies, products, people or topics to keep an eye on
  questions: string[];      // questions the reader wants answered; Savant may take one up
  avoid: string[];          // topics or companies to leave alone this cycle
  focus: { key: string; weight: number }[];  // themes, weight -2 (less) to 2 (more)
  targetHint: string | null; // a one-shot nudge for the next investigation; cleared after the plan reads it
  depth: Depth;
  skepticism: number;       // 0 to 3: how hard the counter-case pushes
  horizonWeeks: number;     // default horizon for a new hypothesis, 4 to 12
  lengthWords: number;      // target length of the investigation, 1800 to 4500
  visual: Visual;           // exhibit density
  tone: number;             // 0 (analytic brief) to 100 (narrative long-form)
  preferPrimary: boolean;   // weight primary documents (filings, orders, transcripts) over reporting
  favorDomains: string[];   // sources to look at first
  blockDomains: string[];   // sources never to use
  audienceNote: string;     // free text: who is reading and what they need
}

export const FOCUS_THEMES: { key: string; label: string }[] = [
  { key: 'labs', label: 'Frontier labs and models' },
  { key: 'compute', label: 'Chips, compute and power' },
  { key: 'banks', label: 'Banks and lenders' },
  { key: 'payments', label: 'Payments and fintech' },
  { key: 'insurance', label: 'Insurance' },
  { key: 'markets', label: 'Capital markets and valuation' },
  { key: 'regulation', label: 'Regulation and policy' },
  { key: 'labor', label: 'Labor and work' },
  { key: 'security', label: 'Security, fraud and risk' },
  { key: 'geopolitics', label: 'Geopolitics and export controls' },
  { key: 'vendors', label: 'Enterprise AI vendors and tools' },
];

export const DEFAULT_STEER: SavantSteer = {
  watchlist: [],
  questions: [],
  avoid: [],
  focus: [],
  targetHint: null,
  depth: 'standard',
  skepticism: 2,
  horizonWeeks: 8,
  lengthWords: 3000,
  visual: 'rich',
  tone: 65,
  preferPrimary: true,
  favorDomains: [],
  blockDomains: [],
  audienceNote: 'People leading AI adoption inside large regulated financial institutions, and the executives they report to.',
};

const strList = (v: unknown, max = 20, len = 160): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim().slice(0, len)).filter(Boolean).slice(0, max) : [];
const clampNum = (v: unknown, lo: number, hi: number, dflt: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
const domain = (s: string) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');

// Parses a stored or submitted steer object; anything missing or invalid
// takes the default, so a partial object is always safe.
export function resolveSteer(stored: unknown): SavantSteer {
  const o = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  const focus = Array.isArray(o.focus)
    ? (o.focus as Record<string, unknown>[]).filter((f) => f && typeof f.key === 'string' && FOCUS_THEMES.some((t) => t.key === f.key))
        .map((f) => ({ key: String(f.key), weight: Math.round(clampNum(f.weight, -2, 2, 0)) })).filter((f) => f.weight !== 0)
    : [];
  return {
    watchlist: strList(o.watchlist, 30, 80),
    questions: strList(o.questions, 12, 300),
    avoid: strList(o.avoid, 20, 80),
    focus,
    targetHint: typeof o.targetHint === 'string' && o.targetHint.trim() ? o.targetHint.trim().slice(0, 300) : null,
    depth: typeof o.depth === 'string' && o.depth in DEPTH ? (o.depth as Depth) : DEFAULT_STEER.depth,
    skepticism: Math.round(clampNum(o.skepticism, 0, 3, DEFAULT_STEER.skepticism)),
    horizonWeeks: Math.round(clampNum(o.horizonWeeks, 4, 12, DEFAULT_STEER.horizonWeeks)),
    lengthWords: Math.round(clampNum(o.lengthWords, 1800, 4500, DEFAULT_STEER.lengthWords) / 100) * 100,
    visual: o.visual === 'light' || o.visual === 'max' || o.visual === 'rich' ? o.visual : DEFAULT_STEER.visual,
    tone: Math.round(clampNum(o.tone, 0, 100, DEFAULT_STEER.tone)),
    preferPrimary: typeof o.preferPrimary === 'boolean' ? o.preferPrimary : DEFAULT_STEER.preferPrimary,
    favorDomains: strList(o.favorDomains, 20, 80).map(domain).filter(Boolean),
    blockDomains: strList(o.blockDomains, 20, 80).map(domain).filter(Boolean),
    audienceNote: typeof o.audienceNote === 'string' && o.audienceNote.trim() ? o.audienceNote.trim().slice(0, 500) : DEFAULT_STEER.audienceNote,
  };
}

// ---------------------------------------------------------------- costs

export interface Rate { input: number; output: number; cacheRead: number }   // USD per million tokens
export type Rates = Record<string, Rate>;
export const WEB_SEARCH_USD = 0.01;   // per search (USD 10 per 1,000)

// Newer Claude models tokenize the same text into ~30% more tokens than the
// Sonnet 4.6 tokenizer the old profile was measured on; the new profile is
// an estimate in the new tokenizer already, so no factor applies.
export interface TaskEstimate { task: SavantTask; model: string; usd: number; missingRate: boolean }
export interface IssueEstimate { tasks: TaskEstimate[]; perIssue: number; perMonth: number; overBudget: boolean; missingRates: string[] }

export function estimateIssue(models: Record<SavantTask, string>, steer: Pick<SavantSteer, 'depth'>, rates: Rates, budgetUsd: number): IssueEstimate {
  const factor = DEPTH[steer.depth]?.factor ?? 1;
  const missing = new Set<string>();
  const tasks = TASKS.map((t): TaskEstimate => {
    const model = models[t.key];
    const rate = rates[model];
    if (!rate) missing.add(model);
    const k = t.scalesWithDepth ? factor : 1;
    const p = t.profile;
    const tokens = rate ? (p.input * rate.input + p.cacheRead * rate.cacheRead + p.output * rate.output) / 1_000_000 : 0;
    const web = (p.webSearches ?? 0) * WEB_SEARCH_USD;
    return { task: t.key, model, usd: (tokens + web) * k, missingRate: !rate };
  });
  const perIssue = tasks.reduce((s, t) => s + t.usd, 0);
  return { tasks, perIssue, perMonth: perIssue * 4.33, overBudget: perIssue > budgetUsd, missingRates: [...missing] };
}

export const featureTask = (feature: string): SavantTask | null =>
  TASKS.find((t) => t.features.includes(feature))?.key ?? null;

export const fmtUsd = (n: number): string => (n > 0 && n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`);
