// The chat's live activity (lib/ask/activity.ts): tool labels, status kinds,
// snippet titles, the client reducer (thinking, tool start/done pairing,
// found records, web counts, the end fold) and the summary line.
//   node scripts/test-ask-activity.mjs
import assert from 'node:assert/strict';
import {
  activitySummary, applyActivity, currentStep, kindForTool, newActivity, pastTense, readableStatus,
  statusKindOf, THINKING_CAP, THOUGHT_STEP_CAP, titleFromSnippet, toolLabel,
} from '../lib/ask/activity.ts';

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); n++; };

// ---- labels and kinds (server side)
eq(toolLabel('search_atlas', { query: 'agents in banks' }), 'Searching the Atlas for "agents in banks"', 'search label');
eq(toolLabel('search_atlas', {}), 'Searching the Atlas for', 'search label without a query');
eq(toolLabel('fetch_record', { kind: 'claim', id: '3.5' }), 'Opening claim 3.5', 'fetch label');
eq(toolLabel('fetch_record', null), 'Opening a record', 'fetch label without input');
eq(toolLabel('web_search', { query: 'OpenAI revenue' }), 'Searching the web for "OpenAI revenue"', 'web label');
eq(toolLabel('metrics', { company: 'Nvidia' }), 'Checking market data for Nvidia', 'metrics label');
eq(toolLabel('company', { company: 'Cohere' }), 'Looking up Cohere', 'company label');
eq(toolLabel('question_map', { question: 'unit-economics' }), 'Opening the map for unit-economics', 'map label');
eq(toolLabel('report', { kind: 'daily_edition' }), 'Reading the daily edition report', 'report label');
eq(toolLabel('brand_new_tool', {}), 'Using brand new tool', 'unknown tool label');
ok(toolLabel('search_atlas', { query: 'x'.repeat(300) }).length < 110, 'long queries are clipped');
ok(!/—/.test(['search_atlas', 'fetch_record', 'web_search', 'metrics', 'company', 'timeline', 'question_map', 'whats_new', 'engine_status', 'tooling', 'startups', 'report', 'show_view'].map((t) => toolLabel(t, { query: 'q', kind: 'table' })).join(' ')), 'no em dash in any label');
eq(kindForTool('search_atlas'), 'search', 'search kind');
eq(kindForTool('fetch_record'), 'read', 'read kind');
eq(kindForTool('web_search'), 'web', 'web kind');
eq(kindForTool('metrics'), 'tool', 'other tools are tool');
eq(statusKindOf('Searching the web: banks'), 'web', 'web status');
eq(statusKindOf('Writing the answer'), 'write', 'write status');
eq(statusKindOf('Checking the answer against the records'), 'verify', 'verify status');
eq(statusKindOf('Reading the question and the map'), 'plan', 'plan status');
eq(statusKindOf('Searched the Atlas for "x": 3 records'), 'search', 'search status');
eq(statusKindOf('Read [claim 3.5]'), 'read', 'read status');
eq(statusKindOf('Budget is 80% used'), 'note', 'other status is a note');

eq(readableStatus('Read [signal S22]'), 'Read signal S22', 'read line without the bracket token');
eq(readableStatus('Read [Q unit-economics]'), 'Read question unit-economics', 'read line for a question');
eq(readableStatus('Read [claim 3.5]'), 'Read claim 3.5', 'read line for a claim');
eq(readableStatus('Searched the Atlas for "x": 3 records'), 'Searched the Atlas for "x": 3 records', 'other lines unchanged');

eq(pastTense('Searching the Atlas for "x"'), 'Searched the Atlas for "x"', 'searching becomes searched');
eq(pastTense('Collecting what is new in the last 15 days'), 'Collected what is new in the last 15 days', 'collecting becomes collected');
eq(pastTense('Looking up Cohere'), 'Looked up Cohere', 'looking up becomes looked up');
eq(pastTense('Read signal S2'), 'Read signal S2', 'already past');

// ---- titles from search snippets
eq(titleFromSnippet('"OpenAI trails targets" (draft) It fell short of...', 'signal'), 'OpenAI trails targets', 'quoted signal title');
eq(titleFromSnippet('"A paper" (arXiv 2401.1): headline', 'paper'), 'A paper', 'quoted paper title');
eq(titleFromSnippet('Recognized revenue (not bookings / ARR run-rate) grows at claimed rates.', 'claim'), 'Recognized revenue (not bookings / ARR run-rate) grows at claimed rates.', 'a claim keeps its parentheses');
eq(titleFromSnippet('(frame) The frame statement', 'claim'), 'The frame statement', 'frame marker dropped');
eq(titleFromSnippet('Capex outruns revenue (economics -> infrastructure)', 'bridge'), 'Capex outruns revenue', 'bridge domains dropped');
eq(titleFromSnippet('Agents stay supervised (under Q agents)', 'stance'), 'Agents stay supervised', 'stance question dropped');
eq(titleFromSnippet('Alignment (active): what models are trained toward', 'concept'), 'Alignment', 'concept name');
ok(titleFromSnippet('x'.repeat(200), 'claim').length <= 90, 'titles fit a chip');

// ---- the reducer (client side)
let t = 1000;
let a = newActivity(t);
const step = (ev, dt = 100) => { t += dt; a = applyActivity(a, ev, t); };
eq(a.steps.map((s) => s.text), ['Reading the question'], 'a turn opens on reading the question');
step({ type: 'status', text: 'Reading the question and the map', kind: 'plan' });
eq(a.steps.length, 1, 'the server plan line renames the opening step');
eq(currentStep(a).text, 'Reading the question and the map', 'plan is current');
step({ type: 'thinking', text: 'The person asks ' });
step({ type: 'thinking', text: 'about banks.' });
eq(a.steps.map((s) => s.kind), ['plan', 'think'], 'thinking opens one step');
ok(a.steps[0].done, 'a new step closes the point step before it');
eq(a.thinking, 'The person asks about banks.', 'thinking accumulates');
eq(a.steps[1].thought, 'The person asks about banks.', 'the think step keeps its reasoning');
step({ type: 'status', text: 'Searching the Atlas for "banks"', kind: 'search', id: 'c1' });
step({ type: 'status', text: 'Opening claim 3.5', kind: 'read', id: 'c2' });
ok(a.steps[1].done, 'tool start closes the thinking step');
ok(!a.steps[2].done && !a.steps[3].done, 'two tool calls run at once');
step({ type: 'found', sources: [{ kind: 'claim', id: '3.5', title: 'Revenue' }, { kind: 'signal', id: 'S3', title: 'OpenAI' }], id: 'c1' });
step({ type: 'found', sources: [{ kind: 'signal', id: 'S3', title: 'OpenAI' }], id: 'c1' });
eq(a.found.length, 2, 'found records dedupe');
eq(a.steps[2].found?.length, 2, 'found records attach to the call that found them');
step({ type: 'found', sources: [{ kind: 'claim', id: '3.6', title: 'Opened' }], id: 'c2' });
eq(a.steps[3].found?.map((f) => f.id), ['3.6'], 'a read attaches its record to the read step, not the newest search');
step({ type: 'found', sources: [{ kind: 'claim', id: '3.5', title: 'Revenue' }], id: 'c2' });
eq(a.steps[3].found?.map((f) => f.id), ['3.6', '3.5'], 'a step shows a record another call already found');
eq(a.found.length, 3, 'the turn count stays deduped');
step({ type: 'found', sources: [{ kind: 'claim', id: '3.7', title: 'Loose' }] });
eq(a.steps[2].found?.length, 3, 'without an id, the newest search step takes them');
step({ type: 'status', text: 'Searched the Atlas for "banks": 2 records', kind: 'search', id: 'c1', done: true });
eq(a.steps[2].text, 'Searched the Atlas for "banks": 2 records', 'the done line replaces the start line');
ok(a.steps[2].done && a.steps[2].ok === true, 'the search is done');
step({ type: 'tool_call', id: 'c2', ok: false });
ok(a.steps[3].done && a.steps[3].ok === false, 'a failed call is marked');
eq(a.steps[3].text, 'Opened claim 3.5', 'a call that ends without its own line reads in the past tense');
step({ type: 'tool_call', id: 'nope', ok: true });
eq(a.steps.length, 4, 'an unknown id changes nothing');
step({ type: 'sources', count: 3 });
step({ type: 'sources', count: 2 });
eq(a.webCount, 3, 'web count only grows');
step({ type: 'thinking', text: '\n\nNow I write.' }, 200);
eq(a.steps.filter((s) => s.kind === 'think').length, 2, 'thinking after tools opens a second step');
step({ type: 'answer' }, 300);
ok(a.steps.every((s) => s.kind !== 'think' || s.done), 'answer text ends the thinking');
ok(a.thinkingMs > 0, 'thinking time is measured');
const before = a.thinkingMs;
step({ type: 'answer' }, 50);
eq(a.thinkingMs, before, 'thinking time is set once');
step({ type: 'end' }, 400);
ok(a.steps.every((s) => s.done), 'end closes every step');
eq(a.ms, t - 1000, 'total time');
const sum = activitySummary(a);
ok(/^Worked for \ds/.test(sum), `summary leads with the time (${sum})`);
ok(sum.includes('1 search') && sum.includes('4 records') && sum.includes('3 web pages'), `summary counts (${sum})`);
eq(a.thinking, '', 'the stored activity drops the duplicate full reasoning');
eq(a.steps.filter((s) => s.kind === 'think').map((s) => s.thought), ['The person asks about banks.', '\n\nNow I write.'], 'each think step keeps its own reasoning');
ok(!/—/.test(sum), 'no em dash in the summary');

// thinking-only turn
let b = newActivity(0);
b = applyActivity(b, { type: 'thinking', text: 'Hmm.' }, 100);
b = applyActivity(b, { type: 'answer' }, 4100);
b = applyActivity(b, { type: 'end' }, 9000);
eq(activitySummary(b), 'Thought for 4s', 'a thinking-only turn says how long it thought');

// caps
let c = newActivity(0);
c = applyActivity(c, { type: 'thinking', text: 'x'.repeat(THINKING_CAP * 3) }, 10);
ok(c.thinking.length <= THINKING_CAP * 2, 'live thinking is bounded');
c = applyActivity(c, { type: 'end' }, 20);
ok(c.steps.every((s) => !s.thought || s.thought.length <= THOUGHT_STEP_CAP + 1), 'stored reasoning per step is capped');
let d = newActivity(0);
for (let i = 0; i < 20; i++) d = applyActivity(d, { type: 'found', sources: [{ kind: 'claim', id: `1.${i}`, title: 't' }, { kind: 'claim', id: `2.${i}`, title: 't' }, { kind: 'claim', id: `3.${i}`, title: 't' }] }, i);
ok(d.found.length <= 40, 'found records are capped');
eq(newActivity(0).found.length, 0, 'fresh activity has found nothing');
eq(currentStep(newActivity(0)).kind, 'plan', 'a fresh turn is reading the question');
let e = newActivity(0);
e = applyActivity(e, { type: 'answer' }, 50);
ok(e.steps[0].done, 'answer text ends the opening plan step');

console.log(`ok: ask activity (${n} checks)`);
