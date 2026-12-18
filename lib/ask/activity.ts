// The chat's live activity (2026-12-06): what the answer is doing while it
// works, the way current chatbots show it. Pure and import-free so the server
// (labels, kinds), the client (the reducer) and plain-Node tests share it.
//
// Wire (v2 NDJSON, lib/ask/v2-events.ts): `thinking` deltas (the model's
// summarized reasoning), `status` lines with a `kind` and, for a tool call, the
// call `id` (a start line before the call runs, a `done` line when it
// finishes), `tool_call` (the call ended, ok or not), `found` (records a search
// surfaced) and `sources` (web pages, cumulative).

export type StepKind = 'plan' | 'think' | 'search' | 'read' | 'web' | 'tool' | 'view' | 'write' | 'verify' | 'note';

export interface ActivityStep {
  kind: StepKind;
  text: string;
  id?: string; // the tool call id, for start/done pairing
  done: boolean;
  ok?: boolean;
  at: number; // ms since the turn started
  found?: FoundRecord[]; // records this step surfaced
  thought?: string; // a think step: the reasoning written during it
}

export interface FoundRecord {
  kind: string; // a PeekKind
  id: string; // claim/bridge/stance code, slug, or a tag (S3, P4, ...)
  title: string;
}

export interface Activity {
  startedAt: number; // epoch ms (client clock)
  ms: number; // total, set when the turn ends
  thinking: string;
  thinkingMs: number; // first thinking delta to first answer text
  steps: ActivityStep[];
  found: FoundRecord[];
  webCount: number;
}

export const THINKING_CAP = 6000; // characters kept on a stored message
export const FOUND_CAP = 40;

// A turn opens on "Reading the question" at once (the lane and model choice
// take a few seconds before the server's first line); the server's plan line
// then renames it instead of adding a second one.
export function newActivity(now: number): Activity {
  return { startedAt: now, ms: 0, thinking: '', thinkingMs: 0, steps: [{ kind: 'plan', text: 'Reading the question', done: false, at: 0 }], found: [], webCount: 0 };
}
export const THOUGHT_STEP_CAP = 3000;

// ---------------------------------------------------------------- server side

const TOOL_KIND: Record<string, StepKind> = {
  search_atlas: 'search', search_articles: 'search', search_items: 'search',
  fetch_record: 'read', report: 'read', question_map: 'read',
  web_search: 'web',
  show_view: 'view',
};
export const kindForTool = (name: string): StepKind => TOOL_KIND[name] ?? 'tool';

const str = (o: Record<string, unknown>, k: string): string => {
  const v = o[k];
  return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 80) : '';
};
const quoted = (s: string) => (s ? ` "${s}"` : '');

// The line shown while a tool runs. Plain words, sentence case, no em dash.
export function toolLabel(name: string, input: unknown): string {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  switch (name) {
    case 'search_atlas': return `Searching Halftone for${quoted(str(o, 'query'))}`;
    case 'search_articles': return `Searching source articles for${quoted(str(o, 'query'))}`;
    case 'search_items': return `Searching news items for${quoted(str(o, 'query'))}`;
    case 'fetch_record': {
      const id = str(o, 'id');
      const kind = str(o, 'kind');
      return id ? `Opening ${kind || 'record'} ${id}` : 'Opening a record';
    }
    case 'web_search': return `Searching the web for${quoted(str(o, 'query'))}`;
    case 'metrics': return `Checking market data${str(o, 'company') ? ` for ${str(o, 'company')}` : ''}`;
    case 'company': return `Looking up ${str(o, 'company') || 'a company'}`;
    case 'timeline': return `Building a timeline${str(o, 'topic') ? ` of ${str(o, 'topic')}` : ''}`;
    case 'question_map': return `Opening the map${str(o, 'question') ? ` for ${str(o, 'question')}` : ''}`;
    case 'whats_new': return `Checking what is new${str(o, 'topic') ? ` in ${str(o, 'topic')}` : ''}`;
    case 'engine_status': return 'Checking the engines';
    case 'tooling': return `Searching the tooling market${quoted(str(o, 'query'))}`;
    case 'startups': return `Searching startups${quoted(str(o, 'query'))}`;
    case 'report': return `Reading the ${str(o, 'kind').replace(/_/g, ' ') || 'Halftone'} report`;
    case 'show_view': return `Drawing a ${str(o, 'kind') || 'view'}`;
    default: return `Using ${name.replace(/_/g, ' ')}`;
  }
}

// A record title from a search snippet: the first line, trimmed to fit a chip.
export function titleFromSnippet(snippet: string, kind = ''): string {
  const first = (snippet.split('\n').find((l) => l.trim()) ?? '').replace(/^\(frame\)\s*/, '').trim();
  const quotedTitle = first.match(/^"([^"]+)"/);
  let t = first;
  if (quotedTitle) t = quotedTitle[1];
  else if (kind === 'concept' || kind === 'thread') t = first.split(' (')[0];
  else if (kind === 'bridge') t = first.replace(/\s\([^()]*->[^()]*\)$/, '');
  else if (kind === 'stance') t = first.replace(/\s\(under Q [^()]*\)$/, '');
  t = t.replace(/\s+/g, ' ').trim();
  return t.length > 90 ? `${t.slice(0, 89).trimEnd()}…` : t;
}

// "Read [signal S22]" (the deep route's wording) reads as "Read signal S22".
export function readableStatus(text: string): string {
  return text.replace(/^Read \[(?:Q (\S+)|(\w+) ([^\]]+))\]$/, (_m, qSlug: string | undefined, kind: string, id: string) =>
    qSlug ? `Read question ${qSlug}` : `Read ${kind} ${id}`);
}

// A finished step reads in the past tense ("Searching the Atlas for x" while
// it runs, "Searched the Atlas for x" once done).
const PAST: [RegExp, string][] = [
  [/^Searching\b/, 'Searched'], [/^Opening\b/, 'Opened'], [/^Checking\b/, 'Checked'],
  [/^Looking up\b/, 'Looked up'], [/^Building\b/, 'Built'], [/^Reading\b/, 'Read'],
  [/^Drawing\b/, 'Drew'], [/^Using\b/, 'Used'], [/^Collecting\b/, 'Collected'],
  [/^Fetching\b/, 'Fetched'], [/^Finding\b/, 'Found'], [/^Gathering\b/, 'Gathered'],
];
export function pastTense(text: string): string {
  for (const [re, word] of PAST) if (re.test(text)) return text.replace(re, word);
  return text;
}

// ---------------------------------------------------------------- client side

export type ActivityEvent =
  | { type: 'thinking'; text: string }
  | { type: 'status'; text: string; kind?: StepKind; id?: string; done?: boolean }
  | { type: 'tool_call'; id?: string; ok: boolean }
  | { type: 'found'; sources: FoundRecord[]; id?: string }
  | { type: 'sources'; count: number }
  | { type: 'answer' } // the first answer text arrived
  | { type: 'end' };

// Folds one stream event into the activity. Returns a new object (React state).
export function applyActivity(a: Activity, ev: ActivityEvent, now: number): Activity {
  const at = Math.max(0, now - a.startedAt);
  // A point step (no id) ends the step before it; tool steps end on their own.
  const closeOpenPoint = (steps: ActivityStep[]) =>
    steps.map((s) => (!s.done && !s.id ? { ...s, done: true, text: pastTense(s.text) } : s));
  switch (ev.type) {
    case 'thinking': {
      const text = a.thinking + ev.text;
      let steps = a.steps;
      const last = steps[steps.length - 1];
      if (!last || last.kind !== 'think' || last.done) steps = [...closeOpenPoint(steps), { kind: 'think', text: 'Thinking', done: false, at, thought: '' }];
      else steps = steps.slice();
      const i = steps.length - 1;
      const thought = (steps[i].thought ?? '') + ev.text;
      steps[i] = { ...steps[i], thought: thought.length > THOUGHT_STEP_CAP * 2 ? thought.slice(-THOUGHT_STEP_CAP * 2) : thought };
      return { ...a, thinking: text.length > THINKING_CAP * 2 ? text.slice(-THINKING_CAP * 2) : text, steps };
    }
    case 'status': {
      const kind = ev.kind ?? 'note';
      if (ev.id) {
        const i = a.steps.findIndex((s) => s.id === ev.id);
        if (i >= 0) {
          const steps = a.steps.slice();
          const done = ev.done ?? steps[i].done;
          steps[i] = { ...steps[i], text: done ? pastTense(ev.text) : ev.text, done, ok: ev.done ? true : steps[i].ok };
          return { ...a, steps };
        }
        return { ...a, steps: [...closeOpenPoint(a.steps), { kind, text: ev.done ? pastTense(ev.text) : ev.text, id: ev.id, done: !!ev.done, ok: ev.done ? true : undefined, at }] };
      }
      const last = a.steps[a.steps.length - 1];
      if (kind === 'plan' && last && last.kind === 'plan' && !last.done) {
        const steps = a.steps.slice();
        steps[steps.length - 1] = { ...last, text: ev.text };
        return { ...a, steps };
      }
      return { ...a, steps: [...closeOpenPoint(a.steps), { kind, text: ev.text, done: false, at }] };
    }
    case 'tool_call': {
      if (!ev.id) return a;
      const steps = a.steps.map((s) => (s.id === ev.id ? { ...s, text: pastTense(s.text), done: true, ok: ev.ok } : s));
      return { ...a, steps };
    }
    case 'found': {
      const key = (f: FoundRecord) => `${f.kind}:${f.id}`;
      const valid = ev.sources.filter((f) => f && f.id);
      if (!valid.length) return a;
      // The turn's count dedupes across calls; each step still shows every
      // record it touched (a read of a claim a search already found).
      const seen = new Set(a.found.map(key));
      const fresh = valid.filter((f) => !seen.has(key(f)));
      // Attach to the call that found them (its id), else the newest search.
      const steps = a.steps.slice();
      let at2 = ev.id ? steps.findIndex((s) => s.id === ev.id) : -1;
      if (at2 < 0) for (let i = steps.length - 1; i >= 0; i--) if (steps[i].kind === 'search') { at2 = i; break; }
      if (at2 >= 0) {
        const mine = new Set((steps[at2].found ?? []).map(key));
        const add = valid.filter((f) => !mine.has(key(f)));
        if (add.length) steps[at2] = { ...steps[at2], found: [...(steps[at2].found ?? []), ...add].slice(0, 12) };
      }
      return { ...a, steps, found: fresh.length ? [...a.found, ...fresh].slice(0, FOUND_CAP) : a.found };
    }
    case 'sources':
      return ev.count > a.webCount ? { ...a, webCount: ev.count } : a;
    case 'answer': {
      const steps = a.steps.map((s) => ((s.kind === 'think' || s.kind === 'plan') && !s.done ? { ...s, done: true, text: pastTense(s.text) } : s));
      return { ...a, steps, thinkingMs: a.thinkingMs || (a.thinking ? at : 0) };
    }
    case 'end':
      return {
        ...a,
        ms: at,
        // Each think step keeps its own reasoning; the running total was only
        // for the live window, so the stored copy drops it.
        thinking: a.steps.some((s) => s.thought) ? '' : a.thinking.length > THINKING_CAP ? a.thinking.slice(0, THINKING_CAP) + '…' : a.thinking,
        steps: a.steps.map((s) => {
          const t = s.thought && s.thought.length > THOUGHT_STEP_CAP ? `${s.thought.slice(0, THOUGHT_STEP_CAP)}…` : s.thought;
          return { ...s, done: true, text: s.done ? s.text : pastTense(s.text), ...(t !== undefined ? { thought: t } : {}) };
        }),
      };
  }
}

// The step a live turn is on: the newest unfinished one, else the newest.
export function currentStep(a: Activity): ActivityStep | null {
  for (let i = a.steps.length - 1; i >= 0; i--) if (!a.steps[i].done) return a.steps[i];
  return a.steps[a.steps.length - 1] ?? null;
}

const secs = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};

// "Worked for 14s · 2 searches · 12 records · 5 web pages", or "Thought for 6s"
// when the model only thought.
export function activitySummary(a: Activity): string {
  const searches = a.steps.filter((s) => s.kind === 'search' || s.kind === 'web').length;
  const bits: string[] = [];
  const toolish = a.steps.some((s) => s.kind !== 'think' && s.kind !== 'plan' && s.kind !== 'write' && s.kind !== 'verify' && s.kind !== 'note');
  const thought = !!a.thinking || a.steps.some((s) => s.kind === 'think');
  bits.push(!toolish && thought ? `Thought for ${secs(a.thinkingMs || a.ms)}` : `Worked for ${secs(a.ms)}`);
  if (searches) bits.push(`${searches} search${searches === 1 ? '' : 'es'}`);
  if (a.found.length) bits.push(`${a.found.length} record${a.found.length === 1 ? '' : 's'}`);
  if (a.webCount) bits.push(`${a.webCount} web page${a.webCount === 1 ? '' : 's'}`);
  return bits.join(' · ');
}

// Server: one helper so every status line carries its kind.
export function statusKindOf(text: string): StepKind {
  if (/^Searching the web|^Searched the web/i.test(text)) return 'web';
  if (/^Writing|^Separating/i.test(text)) return 'write';
  if (/^Checking the answer/i.test(text)) return 'verify';
  if (/^Reading the question/i.test(text)) return 'plan';
  if (/^Searched|^Searching/i.test(text)) return 'search';
  if (/^Read |^Opening/i.test(text)) return 'read';
  return 'note';
}
