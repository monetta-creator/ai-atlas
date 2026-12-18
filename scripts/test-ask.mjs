// Tests for the Ask workspace's pure logic: the multi-turn wire contract
// (lib/ask/history.ts), the localStorage conversation store
// (components/ask/store.ts, run against a shim), citation parsing with offset
// tags and merged maps (lib/ask/verify.ts), and house style on the starter and
// registry strings. No DB, no network.
//
// Run: node scripts/test-ask.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// localStorage shim BEFORE the store module loads.
const backing = new Map();
globalThis.localStorage = {
  getItem: (k) => (backing.has(k) ? backing.get(k) : null),
  setItem: (k, v) => { backing.set(k, String(v)); },
  removeItem: (k) => { backing.delete(k); },
};
globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };

const {
  parseAskBody, clampHistory, retrievalQuery, clampSignalOffset, expandVocabulary,
  encodeCostReport, extractCostReport, parseCostReport, COST_MARKER,
  USER_TURN_CAP, ASSISTANT_TURN_CAP, MAX_MESSAGES, CHAR_BUDGET,
} = await import('../lib/ask/history.ts');
const { parseCitations, toPeekId } = await import('../lib/ask/verify.ts');
const { EXAMPLE_QUESTIONS } = await import('../components/ask/starters.ts');
const store = await import('../components/ask/store.ts');

let failures = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failures++;
    console.error(`FAIL  ${name}: ${e.message}`);
  }
};

// ---- history: parseAskBody ---------------------------------------------------
check('parseAskBody: legacy { query }', () =>
  assert.deepEqual(parseAskBody({ query: ' hi ' }), [{ role: 'user', content: 'hi' }]));
check('parseAskBody: messages shape', () =>
  assert.deepEqual(
    parseAskBody({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }] })?.length,
    3
  ));
check('parseAskBody: drops empty turns', () =>
  assert.deepEqual(parseAskBody({ messages: [{ role: 'user', content: '  ' }, { role: 'user', content: 'q' }] }), [{ role: 'user', content: 'q' }]));
check('parseAskBody: rejects assistant-last', () =>
  assert.equal(parseAskBody({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] }), null));
check('parseAskBody: rejects junk', () => {
  assert.equal(parseAskBody(null), null);
  assert.equal(parseAskBody({}), null);
  assert.equal(parseAskBody({ messages: [{ role: 'system', content: 'x' }] }), null);
  assert.equal(parseAskBody({ messages: 'nope' }), null);
});

// ---- history: clampHistory ---------------------------------------------------
check('clampHistory: user turn clamped to cap', () => {
  const out = clampHistory([{ role: 'user', content: 'x'.repeat(5000) }]);
  assert.equal(out[0].content.length, USER_TURN_CAP);
});
check('clampHistory: long assistant clipped from the head with marker', () => {
  const out = clampHistory([
    { role: 'user', content: 'q' },
    { role: 'assistant', content: 'a'.repeat(9000) },
    { role: 'user', content: 'follow' },
  ]);
  const assistant = out.find((m) => m.role === 'assistant');
  assert.ok(assistant.content.startsWith('[...] '));
  assert.equal(assistant.content.length, ASSISTANT_TURN_CAP + 6);
});
check('clampHistory: keeps at most MAX_MESSAGES, drops oldest whole', () => {
  const msgs = [];
  for (let i = 0; i < 20; i++) {
    msgs.push({ role: 'user', content: `u${i}` });
    msgs.push({ role: 'assistant', content: `a${i}` });
  }
  msgs.push({ role: 'user', content: 'latest' });
  const out = clampHistory(msgs);
  assert.ok(out.length <= MAX_MESSAGES);
  assert.equal(out[out.length - 1].content, 'latest');
  assert.equal(out[0].role, 'user');
});
check('clampHistory: char budget forces drops, latest always kept', () => {
  const big = 'x'.repeat(1900);
  const msgs = [
    { role: 'user', content: big }, { role: 'assistant', content: big },
    { role: 'user', content: big }, { role: 'assistant', content: big },
    { role: 'user', content: big }, { role: 'assistant', content: big },
    { role: 'user', content: 'latest question' },
  ];
  const out = clampHistory(msgs);
  const total = out.reduce((n, m) => n + m.content.length, 0);
  assert.ok(total <= CHAR_BUDGET, `total ${total}`);
  assert.equal(out[out.length - 1].content, 'latest question');
  assert.equal(out[0].role, 'user');
});
check('clampHistory: never starts with an assistant turn', () => {
  const out = clampHistory([
    { role: 'user', content: 'x'.repeat(1990) },
    { role: 'assistant', content: 'y'.repeat(2400) },
    { role: 'user', content: 'z'.repeat(1990) },
    { role: 'assistant', content: 'w'.repeat(2400) },
    { role: 'user', content: 'latest' },
  ]);
  assert.equal(out[0].role, 'user');
  assert.equal(out[out.length - 1].content, 'latest');
});

// ---- history: retrievalQuery + offset ---------------------------------------
check('retrievalQuery: latest plus prior user turn, capped', () => {
  const q = retrievalQuery([
    { role: 'user', content: 'first question about capex' },
    { role: 'assistant', content: 'an answer' },
    { role: 'user', content: 'what contradicts that?' },
  ]);
  assert.ok(q.startsWith('what contradicts that? first question about capex'));
  // The base is capped at 1200; vocabulary expansion appends after the cap.
  const long = retrievalQuery([{ role: 'user', content: 'x'.repeat(3000) }]);
  assert.ok(long.length <= 1200);
});
check('expandVocabulary: street terms gain Halftone terms, direct hits pass through', () => {
  const q = expandVocabulary('are frontier models still beating open source?');
  assert.ok(q.includes('parity'), 'beating -> parity');
  assert.ok(q.includes('open-weight'), 'open source -> open-weight');
  assert.ok(q.startsWith('are frontier models still beating open source?'), 'original text kept first');
  assert.equal(expandVocabulary('what is the capex thesis?'), 'what is the capex thesis?');
});
check('retrievalQuery: expansion terms ride along', () => {
  const q = retrievalQuery([{ role: 'user', content: 'is open source catching up?' }]);
  assert.ok(q.includes('open-weight'));
  assert.ok(q.includes('parity'));
});
check('clampSignalOffset: clamps and defaults', () => {
  assert.equal(clampSignalOffset(undefined), 0);
  assert.equal(clampSignalOffset('7'), 7);
  assert.equal(clampSignalOffset(-3), 0);
  assert.equal(clampSignalOffset(5000), 999);
  assert.equal(clampSignalOffset('nope'), 0);
});

// ---- verify: offset tags + merged maps --------------------------------------
const IDS = { claims: ['2.3'], bridges: [], stances: [], questions: [], concepts: [], threads: [], stanceToQuestion: {} };
check('parseCitations: stale S1 and fresh S7 both resolve through a merged map', () => {
  const merged = { S1: 'uuid-one', S7: 'uuid-seven' };
  const spans = parseCitations('Earlier [signal S1] and now [signal S7] and [claim 2.3].', IDS, merged);
  const codes = spans.flatMap((s) => s.codes);
  assert.equal(codes.length, 3);
  assert.deepEqual(codes.map((c) => c.valid), [true, true, true]);
  assert.equal(codes[0].href, '/signals/uuid-one');
  assert.equal(codes[1].href, '/signals/uuid-seven');
});
check('parseCitations: several citations in one bracket (semicolons, commas, repeated kind words)', () => {
  const sig = { S16: 'uuid-16', I13: 'scan:uuid-13', I44: 'scan:uuid-44', I43: 'intel:uuid-43' };
  const ids = { ...IDS, claims: ['2.3', '3.5'] };
  const spans = parseCitations('A [signal S16; item I13] B [item I44; item I43] C [claim 2.3, claim 3.5] D [S16, I13].', ids, sig);
  assert.equal(spans.length, 4);
  assert.deepEqual(spans.map((sp) => sp.codes.map((c) => `${c.kind}:${c.id}:${c.valid}`)), [
    ['signal:S16:true', 'item:I13:true'],
    ['item:I44:true', 'item:I43:true'],
    ['claim:2.3:true', 'claim:3.5:true'],
    ['signal:S16:true', 'item:I13:true'],
  ]);
});
check('parseCitations: prose in brackets stays prose', () => {
  assert.equal(parseCitations('Use [note; see below] and [this one].', IDS, {}).length, 0);
});
check('parseCitations: unknown tag flags invalid', () => {
  const spans = parseCitations('See [signal S9].', IDS, { S1: 'u' });
  assert.equal(spans[0].codes[0].valid, false);
});

// ---- verify: report tags (R<n>), the descriptor -> section anchor -----------
const EDITION_R = { R7: 'report:edition:2026-09-26:11111111-1111-4111-8111-111111111111:front-0' };
const SAVANT_R = { R2: 'report:savant:2026-09-25:22222222-2222-4222-8222-222222222222:lead' };
const ROUNDUP_R = { R9: 'report:roundup::33333333-3333-4333-8333-333333333333:bottomLine' };
check('parseCitations: [report R7] classifies as report with a bracket kind word', () => {
  const spans = parseCitations('See [report R7].', IDS, EDITION_R);
  const c = spans[0].codes[0];
  assert.equal(c.kind, 'report');
  assert.equal(c.valid, true);
  assert.equal(c.href, '/blotter/2026-09-26#front-0');
});
check('parseCitations: bare [R7] (no kind word) still resolves via STRONG', () => {
  const spans = parseCitations('See [R7].', IDS, EDITION_R);
  assert.equal(spans[0].codes[0].kind, 'report');
  assert.equal(spans[0].codes[0].valid, true);
});
check('parseCitations: report href for savant uses /savant/<week>#<key>', () => {
  const spans = parseCitations('[report R2]', IDS, SAVANT_R);
  assert.equal(spans[0].codes[0].href, '/savant/2026-09-25#lead');
});
check('parseCitations: report href for roundup (empty scope) falls back to /reports/sheet', () => {
  const spans = parseCitations('[report R9]', IDS, ROUNDUP_R);
  assert.equal(spans[0].codes[0].href, '/reports/sheet/33333333-3333-4333-8333-333333333333#bottomLine');
});
check('parseCitations: an unknown report tag flags invalid with no href', () => {
  const spans = parseCitations('[report R99]', IDS, EDITION_R);
  assert.equal(spans[0].codes[0].valid, false);
  assert.equal(spans[0].codes[0].href, null);
});
check('toPeekId: report descriptor collapses to <uuid>:<section>', () => {
  assert.equal(
    toPeekId('report', EDITION_R.R7),
    '11111111-1111-4111-8111-111111111111:front-0'
  );
});
check('toPeekId: signal/paper/item/fact map values pass through unchanged', () => {
  assert.equal(toPeekId('signal', 'uuid-one'), 'uuid-one');
  assert.equal(toPeekId('item', 'scan:uuid-two'), 'scan:uuid-two');
  assert.equal(toPeekId('fact', 'uuid-three'), 'uuid-three');
});
check('toPeekId: a malformed report descriptor passes through unchanged', () => {
  assert.equal(toPeekId('report', 'not-a-descriptor'), 'not-a-descriptor');
});

// ---- verify: history tags (H<n>), the "<uuid>|<url>" descriptor ------------
const HIST_H = { H3: '11111111-1111-4111-8111-111111111111|https://example.com/article' };
check('parseCitations: [history H3] classifies as history with a bracket kind word, href is the article url', () => {
  const spans = parseCitations('See [history H3].', IDS, HIST_H);
  const c = spans[0].codes[0];
  assert.equal(c.kind, 'history');
  assert.equal(c.valid, true);
  assert.equal(c.href, 'https://example.com/article');
});
check('parseCitations: bare [H3] (no kind word) still resolves via STRONG', () => {
  const spans = parseCitations('See [H3].', IDS, HIST_H);
  assert.equal(spans[0].codes[0].kind, 'history');
  assert.equal(spans[0].codes[0].valid, true);
});
check('parseCitations: an unknown history tag flags invalid with no href', () => {
  const spans = parseCitations('[history H99]', IDS, HIST_H);
  assert.equal(spans[0].codes[0].valid, false);
  assert.equal(spans[0].codes[0].href, null);
});
check('toPeekId: history descriptor collapses to the bare uuid', () => {
  assert.equal(toPeekId('history', HIST_H.H3), '11111111-1111-4111-8111-111111111111');
});
check('toPeekId: a malformed history descriptor passes through unchanged', () => {
  assert.equal(toPeekId('history', 'not-a-descriptor'), 'not-a-descriptor');
});

// ---- store -------------------------------------------------------------------
check('store: create, append, title truncation, maps, offset', () => {
  const longFirst = 'a very long opening question that definitely exceeds the sixty character title cap for rails';
  const id = store.createConvo(longFirst);
  assert.equal(store.getConvo(id).title.length, store.TITLE_CAP);
  store.appendMessage(id, { role: 'assistant', content: 'ans', signalMap: { S1: 'u1', S2: 'u2' } });
  store.appendMessage(id, { role: 'user', content: 'more' });
  store.appendMessage(id, { role: 'assistant', content: 'ans2', signalMap: { S1: 'u1', S2: 'u2', S5: 'u5' } });
  const convo = store.getConvo(id);
  assert.equal(convo.messages.length, 4);
  assert.equal(store.maxSignalSuffix(convo), 5);
  assert.deepEqual(store.mergedSignalMap(convo), { S1: 'u1', S2: 'u2', S5: 'u5' });
});
check('store: dropLastAssistant only drops a trailing assistant', () => {
  const id = store.createConvo('q');
  store.appendMessage(id, { role: 'assistant', content: 'a' });
  store.dropLastAssistant(id);
  assert.equal(store.getConvo(id).messages.length, 1);
  store.dropLastAssistant(id); // trailing user: no-op
  assert.equal(store.getConvo(id).messages.length, 1);
});
check('store: trims to MAX_CONVOS', () => {
  for (let i = 0; i < store.MAX_CONVOS + 10; i++) store.createConvo(`c${i}`);
  const raw = JSON.parse(backing.get('atlas_ask_v1'));
  assert.equal(raw.convos.length, store.MAX_CONVOS);
});
check('store: deleteConvo removes', () => {
  const id = store.createConvo('to delete');
  store.deleteConvo(id);
  assert.equal(store.getConvo(id), null);
});

// ---- web sources (the web-search toggle's sentinel wire) ---------------------
const {
  encodeWebSources, extractWebSources, collectWebSources, createWebSourceCollector, WEB_SOURCES_MARKER,
} = await import('../lib/ask/history.ts');

check('web sources: encode/extract round trip', () => {
  const sources = [{ url: 'https://example.com/a', title: 'A story' }];
  const acc = `The answer text.${encodeWebSources(sources)}`;
  const out = extractWebSources(acc);
  assert.equal(out.text, 'The answer text.');
  assert.deepEqual(out.sources, sources);
});
check('web sources: no marker leaves text untouched', () => {
  const out = extractWebSources('Plain answer, no web.');
  assert.equal(out.text, 'Plain answer, no web.');
  assert.deepEqual(out.sources, []);
});
check('web sources: a torn sentinel drops sources, keeps the answer', () => {
  const out = extractWebSources(`Answer.\n${WEB_SOURCES_MARKER}[{"url":"https://x`);
  assert.equal(out.text, 'Answer.');
  assert.deepEqual(out.sources, []);
});
check('web sources: bad urls filtered, titles defaulted, capped at 8', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ url: `https://s${i}.com`, title: '' }));
  const acc = `T${encodeWebSources([{ url: 'javascript:alert(1)', title: 'evil' }])}`;
  assert.deepEqual(extractWebSources(acc).sources, []);
  const out = extractWebSources(`T${WEB_SOURCES_MARKER}${JSON.stringify(many)}`);
  assert.equal(out.sources.length, 8);
  assert.equal(out.sources[0].title, 'https://s0.com');
});
check('collectWebSources: dedupes by url, skips non-text blocks', () => {
  const msg = {
    content: [
      { type: 'server_tool_use' },
      { type: 'text', citations: [
        { type: 'web_search_result_location', url: 'https://a.com/x', title: 'A' },
        { type: 'web_search_result_location', url: 'https://a.com/x', title: 'A again' },
        { type: 'char_location', url: 'https://not-web.com' },
      ] },
      { type: 'text', citations: [{ type: 'web_search_result_location', url: 'https://b.com/y', title: null }] },
    ],
  };
  assert.deepEqual(collectWebSources(msg), [
    { url: 'https://a.com/x', title: 'A' },
    { url: 'https://b.com/y', title: 'https://b.com/y' },
  ]);
});

// ---- web-source collector (the three routes' shared accumulator) -------------
const cite = (url, title) => ({
  type: 'content_block_delta',
  delta: { type: 'citations_delta', citation: { type: 'web_search_result_location', url, title } },
});
const resultBlock = (n) => ({
  type: 'content_block_start',
  content_block: {
    type: 'web_search_tool_result',
    content: Array.from({ length: n }, (_, i) => ({ type: 'web_search_result', url: `https://r${i}.com`, title: `R${i}` })),
  },
});
check('collector: a citations_delta event adds a source', () => {
  const c = createWebSourceCollector(3);
  assert.deepEqual(c.fromStreamEvent(cite('https://a.com/x', 'A')), [{ url: 'https://a.com/x', title: 'A' }]);
  assert.deepEqual(c.list(), [{ url: 'https://a.com/x', title: 'A' }]);
});
check('collector: a non-web citation type is ignored', () => {
  const c = createWebSourceCollector(3);
  const ev = { type: 'content_block_delta', delta: { type: 'citations_delta', citation: { type: 'char_location', url: 'https://x.com' } } };
  assert.deepEqual(c.fromStreamEvent(ev), []);
  assert.deepEqual(c.fromStreamEvent({ type: 'message_start' }), []);
  assert.deepEqual(c.list(), []);
});
check('collector: a result block with 5 results at cap 3 yields 3 seen and 3 listed', () => {
  const c = createWebSourceCollector(3);
  const seen = c.fromStreamEvent(resultBlock(5));
  assert.equal(seen.length, 3);
  assert.equal(c.list().length, 3);
  assert.equal(c.list()[2].url, 'https://r2.com');
  // fromContentBlocks reads the same block shape off a finished message.
  const c5 = createWebSourceCollector(5);
  assert.equal(c5.fromContentBlocks([{ type: 'text' }, resultBlock(5).content_block]).length, 5);
  assert.deepEqual(c5.fromContentBlocks([{ type: 'text' }]), []);
});
check('collector: a duplicate url is seen again but list() stays deduped', () => {
  const c = createWebSourceCollector(3);
  c.fromStreamEvent(cite('https://a.com/x', 'A'));
  assert.deepEqual(c.fromStreamEvent(cite('https://a.com/x', 'A again')), [{ url: 'https://a.com/x', title: 'A again' }]);
  assert.deepEqual(c.list(), [{ url: 'https://a.com/x', title: 'A' }]);
});
check('collector: a null title falls back to the url, long fields clamp', () => {
  const c = createWebSourceCollector(3);
  c.fromStreamEvent(cite('https://b.com/y', null));
  c.fromStreamEvent(cite(`https://c.com/${'z'.repeat(700)}`, 't'.repeat(300)));
  assert.equal(c.list()[0].title, 'https://b.com/y');
  assert.equal(c.list()[1].url.length, 600);
  assert.equal(c.list()[1].title.length, 200);
});
check('collector: fromMessage merges finalMessage citations without duplicating', () => {
  const c = createWebSourceCollector(3);
  c.fromStreamEvent(cite('https://a.com/x', 'A'));
  c.fromMessage({ content: [
    { type: 'text', citations: [
      { type: 'web_search_result_location', url: 'https://a.com/x', title: 'A' },
      { type: 'web_search_result_location', url: 'https://d.com/w', title: 'D' },
    ] },
  ] });
  assert.deepEqual(c.list(), [
    { url: 'https://a.com/x', title: 'A' },
    { url: 'https://d.com/w', title: 'D' },
  ]);
});

// ---- cost report sentinel ----------------------------------------------------
check('cost report: encode/extract round-trip', () => {
  const report = {
    cost_usd: 0.0231, input_tokens: 41200, output_tokens: 2100,
    cache_read_tokens: 30000, searches: 2, rounds: 5, model: 'claude-haiku-4-5',
  };
  const { text, cost } = extractCostReport(`The answer.${encodeCostReport(report)}`);
  assert.equal(text, 'The answer.');
  assert.deepEqual(cost, report);
});
check('cost report: missing or torn sentinel yields null, answer kept', () => {
  assert.deepEqual(extractCostReport('Plain answer.'), { text: 'Plain answer.', cost: null });
  const torn = extractCostReport(`Answer.\n${COST_MARKER}{"cost_usd": 0.1`);
  assert.equal(torn.text, 'Answer.');
  assert.equal(torn.cost, null);
});
check('cost report: cost line before web-sources line, both extract', () => {
  const report = {
    cost_usd: 0.004, input_tokens: 9000, output_tokens: 800,
    cache_read_tokens: 0, searches: 1, rounds: 1, model: 'claude-haiku-4-5',
  };
  const acc = `Answer.${encodeCostReport(report)}${encodeWebSources([{ url: 'https://a.com/x', title: 'A' }])}`;
  const w = extractWebSources(acc);
  assert.equal(w.sources.length, 1);
  const c = extractCostReport(w.text);
  assert.equal(c.text, 'Answer.');
  assert.deepEqual(c.cost, report);
});
check('parseCostReport: clamps junk', () => {
  assert.equal(parseCostReport(null), null);
  const p = parseCostReport({ cost_usd: -1, input_tokens: 'nope', model: 42 });
  assert.equal(p.cost_usd, 0);
  assert.equal(p.input_tokens, 0);
  assert.equal(p.model, '');
});

// ---- house style -------------------------------------------------------------
// The starter list became the lobby's EXAMPLE_QUESTIONS strings in the
// 2026-08-13 polish; the count assertion tracks the live list.
check('example questions: non-empty, no em dash anywhere', () => {
  assert.ok(EXAMPLE_QUESTIONS.length >= 4);
  for (const s of EXAMPLE_QUESTIONS) {
    assert.ok(typeof s === 'string' && !s.includes('—'), s);
  }
});

// ---- prompt.ts source: intel items/facts are in the model's vocabulary -------
// lib/ask/prompt.ts imports via the "@/" alias, which plain Node type-stripping
// cannot resolve, so this checks the source text directly rather than importing
// the module (mirrors the house-style checks above, which check strings, not
// behavior).
check('prompt.ts: system text teaches item/fact citation syntax', () => {
  const src = readFileSync(
    fileURLToPath(new URL('../lib/ask/prompt.ts', import.meta.url)),
    'utf8'
  );
  assert.ok(src.includes('[item I3]'), 'citation example list should include [item I3]');
  assert.ok(src.includes('[fact X31]'), 'citation example list should include [fact X31]');
  assert.ok(/labeled I<n>|item.*labeled I/i.test(src), 'should describe the item tag');
  assert.ok(/labeled X<n>|fact.*labeled X/i.test(src), 'should describe the fact tag');
  assert.ok(!src.includes('—'), 'no em dash in prompt.ts');
});
check('prompt.ts: system text teaches history citation syntax', () => {
  const src = readFileSync(
    fileURLToPath(new URL('../lib/ask/prompt.ts', import.meta.url)),
    'utf8'
  );
  assert.ok(src.includes('[history H3]'), 'citation example list should include [history H3]');
  assert.ok(/labeled H<n>|history.*labeled H/i.test(src), 'should describe the history tag');
});

if (failures) {
  console.error(`\n${failures} CHECK(S) FAILED`);
  process.exit(1);
}
console.log('\nALL ASK CHECKS PASSED');
