// Savant 2's pure core (2026-12-06): the evidence file (dossier-core), the
// story validator, flattener, checks, patches and name scrub (story-core),
// the control model's resolvers and cost estimate (control), the v2 plan
// validator (plan-core) and the model capability table (claude-caps).
// No DB, no network. Run: npx -y tsx scripts/test-savant-story.mts
import assert from 'node:assert/strict';
import { emptyDossier, ingestDossier, normUrl, resolveRef, dossierBrief, dossierNumbers, type CorpusEntry, type Dossier } from '../lib/savant/dossier-core';
import { settleJudgment, validateStory, storyMarkdown, storyChecks, applyPatches, scrubNames, cleanMd, normLikelihood, dropSentencesNaming, type StoryContext } from '../lib/savant/story-core';
import { citationOrder, type SavantStory } from '../lib/savant/story-types';
import { resolveModels, resolveSteer, estimateIssue, DEFAULT_MODELS, DEFAULT_STEER, choicesFor, featureTask } from '../lib/savant/control';
import { validatePlanV2, fallbackPlan } from '../lib/savant/plan-core';
import { claudeCaps, withThinkingHeadroom } from '../lib/llm/claude-caps';
import { stripSignature } from '../lib/savant/standards';

let passed = 0; let failed = 0;
const test = (name: string, fn: () => void) => { try { fn(); passed += 1; console.log(`  ok  ${name}`); } catch (e) { failed += 1; console.log(`FAIL  ${name}\n      ${(e as Error).message}`); } };

// ---------------------------------------------------------------- dossier

const corpus = new Map<string, CorpusEntry>([
  [normUrl('https://www.sec.gov/doc/10q.htm'), { url: 'https://www.sec.gov/doc/10q.htm', title: '10-Q', publisher: 'sec.gov', date: null, text: 'Noninterest expense rose to $4.2 billion in the quarter.', kind: 'web_fetch' }],
  [normUrl('https://example-news.com/story'), { url: 'https://example-news.com/story', title: 'A story', publisher: 'example-news.com', date: null, text: null, kind: 'web_search' }],
  ['atlas:S3', { url: '/signals/abc', title: 'S3', publisher: 'Halftone', date: null, text: null, kind: 'atlas' }],
]);
const ictx = { prior: null, corpus, tagHrefs: new Map([['S3', '/signals/abc']]), codeHrefs: new Map([['3.5', '/claim/3.5']]), blockDomains: ['blocked.example'], target: 'Acme Bank', question: 'Did AI cut costs?', leg: 1 };

const raw = {
  summary: 'Costs rose. — It is unclear why.',
  hypotheses: [{ label: 'AI cut costs' }, { label: 'Costs rose anyway' }],
  sources: [
    { ref: 'https://sec.gov/doc/10q.htm', title: 'Acme 10-Q', publisher: 'SEC', type: 'primary', grade: 'A', date: '2026-11-05', quote: 'Noninterest expense rose to $4.2 billion in the quarter.' },
    { ref: 'https://example-news.com/story', title: 'Coverage', type: 'reporting', grade: 'A' },
    { ref: 'https://invented.example/x', title: 'Never found', type: 'reporting', grade: 'B' },
    { ref: 'S3', title: 'Halftone signal', type: 'atlas', grade: 'A' },
  ],
  evidence: [
    { text: 'Noninterest expense rose to $4.2 billion.', source_ref: 'https://www.sec.gov/doc/10q.htm', figures: [{ label: 'Noninterest expense', value: '$4.2 billion', unit: 'USD', date: '2026-09-30' }], bears: [{ h: 'h1', fit: -2 }, { h: 'h2', fit: 2 }] },
    { text: 'Claimed savings of 12 percent.', source_ref: 'https://invented.example/x' },
  ],
  timeline: [{ date: '2026-11-05', event: 'Filed the 10-Q', source_ref: 'https://sec.gov/doc/10q.htm' }],
  open_leads: ['Read the earnings call'],
};

test('ingest keeps only sources the research captured and grades by host', () => {
  const { dossier, dropped } = ingestDossier(raw, ictx);
  assert.equal(dossier.sources.length, 3);
  assert.ok(dropped.some((d) => d.includes('invented.example')));
  const sec = dossier.sources.find((s) => s.url.includes('sec.gov'))!;
  assert.equal(sec.grade, 'A');
  const news = dossier.sources.find((s) => s.url.includes('example-news'))!;
  assert.notEqual(news.grade, 'A', 'a non-official host cannot carry grade A');
  const atlas = dossier.sources.find((s) => s.url === '/signals/abc')!;
  assert.ok(atlas.grade === 'B' || atlas.grade === 'C', 'a Halftone record is at most B');
  assert.equal(dossier.evidence.length, 1, 'evidence on a dropped source is dropped');
  assert.ok(!/—/.test(dossier.summary));
  assert.deepEqual(dossier.sources.map((s) => s.id), ['d1', 'd2', 'd3']);
});

test('any government host may carry grade A; a mirror of a government document may not', () => {
  const c2 = new Map<string, CorpusEntry>([
    [normUrl('https://www.dfs.ny.gov/letter'), { url: 'https://www.dfs.ny.gov/letter', title: 'Letter', publisher: null, date: null, text: null, kind: 'web_fetch' }],
    [normUrl('https://www.mofcom.gov.cn/a'), { url: 'https://www.mofcom.gov.cn/a', title: 'Notice', publisher: null, date: null, text: null, kind: 'web_fetch' }],
    [normUrl('https://mirror.example.com/a'), { url: 'https://mirror.example.com/a', title: 'Mirror', publisher: null, date: null, text: null, kind: 'web_fetch' }],
  ]);
  const { dossier: d } = ingestDossier({ sources: [
    { ref: 'https://www.dfs.ny.gov/letter', title: 'NYDFS letter', type: 'primary', grade: 'A' },
    { ref: 'https://www.mofcom.gov.cn/a', title: 'MOFCOM notice', type: 'primary', grade: 'A' },
    { ref: 'https://mirror.example.com/a', title: 'Mirror of the notice', type: 'primary', grade: 'A' },
  ], evidence: [] }, { ...ictx, corpus: c2 });
  assert.deepEqual(d.sources.map((s) => s.grade), ['A', 'A', 'B']);
});

test('a second pass merges by url and continues the ids', () => {
  const first = ingestDossier(raw, ictx).dossier;
  const second = ingestDossier({ sources: [{ ref: 'https://www.sec.gov/doc/10q.htm', title: 'dup', type: 'primary', grade: 'A' }, { ref: '3.5', title: 'A position', type: 'atlas', grade: 'B' }], evidence: [] }, { ...ictx, prior: first, leg: 2 });
  assert.equal(second.dossier.sources.length, 4);
  assert.equal(second.dossier.sources.at(-1)!.id, 'd4');
  assert.equal(second.dossier.sources.at(-1)!.url, '/claim/3.5');
});

test('resolveRef: tags, codes and urls resolve only when captured', () => {
  assert.equal(resolveRef('S3', ictx)?.url, '/signals/abc');
  assert.equal(resolveRef('[S9]', ictx), null);
  assert.equal(resolveRef('3.5', ictx)?.url, '/claim/3.5');
  assert.equal(resolveRef('https://nowhere.example', ictx), null);
});

test('dossierBrief carries ids and quotes; dossierNumbers collects figures', () => {
  const d = ingestDossier(raw, ictx).dossier;
  const brief = dossierBrief(d, 10_000);
  assert.match(brief, /d1/);
  assert.match(brief, /4\.2/);
  const nums = dossierNumbers(d);
  assert.ok(nums.has('4.2'));
});

// ---------------------------------------------------------------- story

const dossier: Dossier = ingestDossier(raw, ictx).dossier;
const sctx: StoryContext = { dossier, allowHrefs: new Set(['/claim/3.5']), visual: 'rich' };

const rawStory = {
  kicker: 'Investigation', title: 'Acme’s AI savings — not in the numbers', dek: 'The filing tells a different story.',
  question: 'Did AI cut costs?',
  judgments: [
    { text: 'Acme has probably not cut costs with AI yet.', likelihood: 'very likely', confidence: 'moderate', basis: 'Expense rose to $4.2 billion [^d1] [^d9].' },
    { text: 'Savings may show later.', likelihood: 'toss-up', confidence: 'Low', basis: 'Nothing yet [^d2].' },
  ],
  blocks: [
    { type: 'p', md: 'The quarterly filing landed on a Tuesday. Noninterest expense rose to $4.2 billion [^d1]. See [the position](/claim/3.5) and [a rogue link](https://rogue.example).' },
    { type: 'exhibit', id: 'x1' },
    { type: 'exhibit', id: 'x2' },
    { type: 'h', text: 'What the filing shows' },
    { type: 'p', md: '<b>Bold</b> claim [^d2].' },
  ],
  exhibits: [
    { id: 'x1', kind: 'keynumbers', title: 'Costs went up', caption: 'From the filing.', sources: ['d1'], items: [{ value: '$4.2 billion', label: 'Noninterest expense', source: 'd1' }, { value: '$9.9 billion', label: 'Invented', source: 'd1' }] },
    { id: 'x2', kind: 'excerpt', title: 'The line', caption: 'Read it.', sources: ['d1'], source: 'd1', text: 'Noninterest expense rose to $4.2 billion in the quarter.', highlights: ['rose to $4.2 billion', 'not in text'] },
    { id: 'x3', kind: 'excerpt', title: 'Made up', caption: '', sources: ['d1'], source: 'd1', text: 'Acme admitted the AI program failed completely.', highlights: [] },
  ],
  counter: 'The savings may be booked next year [^d2].',
  change_view: ['A cost line that falls'],
  method: 'We read the 10-Q [^d1].',
};

test('validateStory: cites, links, numbers, excerpts, placement and sources', () => {
  const { story, dropped } = validateStory(rawStory, sctx);
  assert.ok(!story.title.includes('—'));
  assert.equal(story.judgments[0].likelihood, 'very likely');
  assert.equal(story.judgments[1].likelihood, 'roughly even chance');
  assert.equal(story.judgments[1].confidence, 'low');
  assert.ok(!story.judgments[0].basis.includes('[^d9]'), 'a cite to an unknown source is removed');
  const p0 = (story.blocks[0] as { md: string }).md;
  assert.ok(p0.includes('[the position](/claim/3.5)'));
  assert.ok(!p0.includes('rogue.example') && p0.includes('a rogue link'));
  const kn = story.exhibits.find((e) => e.id === 'x1')!;
  assert.equal((kn as { items: unknown[] }).items.length, 1, 'an untraced number is dropped');
  assert.ok(story.exhibits.some((e) => e.id === 'x2'));
  const ex = story.exhibits.find((e) => e.id === 'x2') as { highlights: string[] };
  assert.deepEqual(ex.highlights, ['rose to $4.2 billion']);
  assert.ok(!story.exhibits.some((e) => e.id === 'x3'), 'an excerpt the research never quoted is dropped');
  assert.ok(dropped.some((d) => d.includes('x3')));
  assert.ok(!(story.blocks.find((b) => b.type === 'p' && b.md.includes('Bold')) as { md: string }).md.includes('<b>'));
  assert.deepEqual(story.sources.map((s) => s.id), ['d1', 'd2']);
  const h = story.blocks.find((b) => b.type === 'h') as { id: string };
  assert.equal(h.id, 'what-the-filing-shows');
});

test('the visual appetite caps placed exhibits', () => {
  const many = { ...rawStory, blocks: [...rawStory.blocks, { type: 'exhibit', id: 'x1' }], exhibits: rawStory.exhibits };
  const { story } = validateStory(many, { ...sctx, visual: 'light' });
  assert.ok(story.blocks.filter((b) => b.type === 'exhibit').length <= 3);
});

test('storyMarkdown numbers cites in reading order and never prints an em dash', () => {
  const { story } = validateStory(rawStory, sctx);
  const md = storyMarkdown(story);
  assert.match(md, /\[1\]\(https:\/\/www\.sec\.gov\/doc\/10q\.htm\)/);
  assert.match(md, /The bottom line/);
  assert.match(md, /Exhibit 1:/);
  assert.ok(!/—/.test(md));
  const order = citationOrder(story);
  assert.equal(order.get('d1'), 1);
});

test('storyChecks flags allegations without a grade-A cite, avoid names and missing counters', () => {
  const { story } = validateStory(rawStory, sctx);
  const bad: SavantStory = { ...story, counter: '', blocks: [...story.blocks, { type: 'p', md: 'Acme misled investors about the program [^d2].' }, { type: 'p', md: 'Globex is mentioned here [^d1].' }] };
  const checks = storyChecks(bad, { avoidNames: ['Globex'] });
  assert.ok(checks.some((c) => c.includes('allegation')));
  assert.ok(checks.some((c) => c.includes('Globex')));
  assert.ok(checks.includes('no counter-case'));
  const ok = storyChecks({ ...story, blocks: [{ type: 'p', md: 'Acme misled investors, the regulator found [^d1].' }] });
  assert.ok(!ok.some((c) => c.includes('allegation')), 'a grade-A cite clears the allegation check');
});

test('applyPatches rejects a patch that introduces a number', () => {
  const { story } = validateStory(rawStory, sctx);
  const r = applyPatches(story, [
    { target: 'block:1', md: 'Expense rose by 37 percent [^d1].' },
    { target: 'counter', md: 'The savings may come next year, the company says [^d2].' },
    { target: 'exhibit:x1', md: null },
    { target: 'nonsense', md: 'x' },
  ], sctx);
  assert.equal(r.applied, 2);
  assert.ok(r.rejected.some((x) => x.startsWith('block:1')));
  assert.ok(r.story.counter.includes('company says'));
  assert.ok(!r.story.exhibits.some((e) => e.id === 'x1'));
  assert.ok(!r.story.blocks.some((b) => b.type === 'exhibit' && b.id === 'x1'));
});

test('scrubNames removes sentences, judgments and exhibits naming an uncovered company', () => {
  const { story } = validateStory(rawStory, sctx);
  const named: SavantStory = {
    ...story,
    judgments: [...story.judgments, { text: 'Initech is ahead.', likelihood: 'likely', confidence: 'low', basis: 'x [^d1]' }],
    blocks: [{ type: 'p', md: 'Acme filed on Tuesday [^d1]. Initech filed too [^d2]. Both matter.' }, ...story.blocks.slice(1)],
  };
  const { story: s, removed } = scrubNames(named, ['Initech']);
  assert.ok(!JSON.stringify(s).includes('Initech'));
  assert.equal(s.judgments.length, story.judgments.length);
  assert.equal((s.blocks[0] as { md: string }).md, 'Acme filed on Tuesday [^d1]. Both matter.');
  assert.ok(removed.length >= 2);
  assert.equal(scrubNames(story, []).story, story);
});

test('dropSentencesNaming keeps every other sentence', () => {
  assert.equal(dropSentencesNaming('Initech cut costs. Acme did not [^d1]. Initech again!', ['Initech']), 'Acme did not [^d1].');
  assert.equal(dropSentencesNaming('Nothing to drop here.', ['Initech']), 'Nothing to drop here.');
  assert.equal(dropSentencesNaming('Initechs plural is a different word.', ['Initech']), 'Initechs plural is a different word.');
});

test('doubled escapes are undone and table cells clip at a word', () => {
  assert.equal(cleanMd('It starts with the words \\"specially designed\\" [^d1].', sctx), 'It starts with the words "specially designed" [^d1].');
  const long = 'Nvidia recorded a $4.5 billion H20 charge after US controls, which the filing describes in detail across several paragraphs of risk factors and notes';
  const { story } = validateStory({ ...rawStory, exhibits: [{ id: 'x9', kind: 'table', title: 'T', caption: '', sources: ['d1'], columns: ['a', 'b'], rows: [{ cells: [long + ' ' + long, 'x'], source: 'd1' }] }], blocks: [...rawStory.blocks, { type: 'exhibit', id: 'x9' }] }, sctx);
  const cell = (story.exhibits.find((e) => e.id === 'x9') as { rows: { cells: string[] }[] }).rows[0].cells[0];
  const full = `${long} ${long}`;
  const kept = cell.slice(0, -1);
  assert.ok(cell.endsWith('…'), 'ends with an ellipsis');
  assert.ok(full.startsWith(kept) && full[kept.length] === ' ', 'cut at a word boundary');
  assert.ok(cell.length <= 221);
});

test('cleanMd and normLikelihood edge cases', () => {
  assert.equal(cleanMd('A — B [^dx] [^d1]', sctx), 'A, B [^d1]');
  assert.equal(normLikelihood('highly likely'), 'very likely');
  assert.equal(normLikelihood('remote'), 'almost no chance');
  assert.equal(normLikelihood(''), 'roughly even chance');
});

// ---------------------------------------------------------------- control

test('resolveModels refuses a non-Anthropic pick on an Anthropic-only task', () => {
  const m = resolveModels({ research: 'z-ai/glm-5.3', editor: 'z-ai/glm-5.3', write: 'claude-sonnet-5-5', plan: 'gpt-9' });
  assert.equal(m.research, DEFAULT_MODELS.research);
  assert.equal(m.editor, 'z-ai/glm-5.3');
  assert.equal(m.write, 'claude-sonnet-5-5');
  assert.equal(m.plan, DEFAULT_MODELS.plan);
  assert.ok(choicesFor('write').every((c) => c.anthropic));
});

test('resolveSteer clamps, normalizes domains and drops unknown focus themes', () => {
  const s = resolveSteer({ depth: 'galaxy', skepticism: 9, horizonWeeks: 1, lengthWords: 9999, visual: 'max', favorDomains: ['https://www.sec.gov/edgar'], focus: [{ key: 'labor', weight: 5 }, { key: 'nope', weight: 1 }, { key: 'markets', weight: 0 }], targetHint: '  ' });
  assert.equal(s.depth, DEFAULT_STEER.depth);
  assert.equal(s.skepticism, 3);
  assert.equal(s.horizonWeeks, 4);
  assert.equal(s.lengthWords, 4500);
  assert.equal(s.visual, 'max');
  assert.deepEqual(s.favorDomains, ['sec.gov']);
  assert.deepEqual(s.focus, [{ key: 'labor', weight: 2 }]);
  assert.equal(s.targetHint, null);
  assert.deepEqual(resolveSteer(null), DEFAULT_STEER);
});

test('estimateIssue scales research with depth and flags missing rates and budget', () => {
  const rates = { 'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 }, 'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 }, 'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 } };
  const std = estimateIssue(DEFAULT_MODELS, { depth: 'standard' }, rates, 15);
  const deep = estimateIssue(DEFAULT_MODELS, { depth: 'deep' }, rates, 15);
  const r = (e: typeof std) => e.tasks.find((t) => t.task === 'research')!.usd;
  assert.ok(Math.abs(r(deep) - 2 * r(std)) < 1e-9);
  assert.equal(std.missingRates.length, 0);
  assert.ok(!std.overBudget);
  assert.ok(estimateIssue(DEFAULT_MODELS, { depth: 'standard' }, rates, 0.01).overBudget);
  assert.deepEqual(estimateIssue({ ...DEFAULT_MODELS, editor: 'z-ai/glm-5.3' }, { depth: 'scan' }, rates, 15).missingRates, ['z-ai/glm-5.3']);
  assert.equal(featureTask('savant_lead'), 'research');
  assert.equal(featureTask('savant_figures'), null);
});

// ---------------------------------------------------------------- plan

test('validatePlanV2 keeps the investigation fields and refuses an avoided target', () => {
  const fallback = fallbackPlan({ rotation: ['capability', 'labor'], recent: [], topCluster: null, weekEnd: '2026-12-11' });
  const ctx = { rotation: ['capability', 'labor'], fallback, avoid: ['Globex'], readerQuestions: ['Is agent hiring real?'], horizonWeeks: 6 };
  const good = validatePlanV2({ target: 'Acme Bank’s agent rollout', key_question: 'Is it live — or a pilot?', question_slug: 'labor', why: 'Because.', explanations: ['Live', 'Pilot', 'Marketing'], leads: ['10-Q'], took_question: 'is agent hiring real?', hypothesis: { statement: 'Acme will cut 5% of roles by June.', what_would_settle_it: ['A filing'], watch: ['ATS'] }, sources_to_pull: [] }, ctx);
  assert.equal(good.target, 'Acme Bank’s agent rollout');
  assert.equal(good.topic, good.target);
  assert.ok(!good.key_question!.includes('—'));
  assert.equal(good.explanations!.length, 3);
  assert.equal(good.took_question, 'is agent hiring real?');
  assert.equal(good.horizon_weeks, 6);
  const avoided = validatePlanV2({ target: 'Globex’s AI', key_question: 'q', question_slug: 'labor', why: 'w', explanations: [], leads: [], took_question: 'made up', hypothesis: { statement: 's', what_would_settle_it: [], watch: [] }, sources_to_pull: [] }, ctx);
  assert.equal(avoided.fallback, true);
  const invented = validatePlanV2({ target: 'X', key_question: 'q', question_slug: 'labor', why: 'w', explanations: ['only one'], leads: [], took_question: 'a question nobody asked', hypothesis: { statement: 's', what_would_settle_it: [], watch: [] }, sources_to_pull: [] }, ctx);
  assert.equal(invented.took_question, null);
  assert.equal(invented.explanations!.length, 2, 'fewer than two explanations get the generic pair');
});

// ---------------------------------------------------------------- caps

test('claudeCaps: forced tool use and thinking headroom per model', () => {
  assert.equal(claudeCaps('claude-opus-5-5').forcedTool, false);
  assert.equal(claudeCaps('claude-sonnet-5-5').forcedTool, false);
  assert.equal(claudeCaps('claude-haiku-5-5').forcedTool, true);
  assert.equal(claudeCaps('claude-haiku-4-5').effort, false);
  assert.equal(claudeCaps('claude-haiku-4-5').thinkingDefault, false);
  assert.equal(withThinkingHeadroom('claude-haiku-4-5', 4000), 4000);
  assert.ok(withThinkingHeadroom('claude-opus-5-5', 4000) >= 10_000);
});

test('stripSignature removes a signature the editor model added', () => {
  assert.equal(stripSignature('We checked every source., Desk Editor', 'the Desk Editor'), 'We checked every source.');
  assert.equal(stripSignature('We checked every source. Signed, the Desk Editor.', 'the Desk Editor'), 'We checked every source.');
  assert.equal(stripSignature('We checked every source', 'the Desk Editor'), 'We checked every source.');
  assert.equal(stripSignature('The Desk Editor checked it all.', 'the Desk Editor'), 'The Desk Editor checked it all.');
});

test('a judgment whose sentence carries its own words takes them as its label (issue No. 12)', () => {
  const j = { text: 'Likely, low confidence: cloud providers will ask buyers.', likelihood: 'very likely' as const, confidence: 'moderate' as const, basis: '' };
  assert.deepEqual(settleJudgment(j), { ...j, text: 'Cloud providers will ask buyers.', likelihood: 'likely', confidence: 'low' });
  assert.equal(settleJudgment({ ...j, text: 'Very unlikely with high confidence. It holds.' }).likelihood, 'very unlikely');
  const plain = { ...j, text: 'Buyers are likely to ask, with low confidence in the timing.' };
  assert.deepEqual(settleJudgment(plain), plain);
});

test('emptyDossier is empty', () => {
  const d = emptyDossier('t', 'q');
  assert.equal(d.sources.length + d.evidence.length + d.stats.legs, 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
