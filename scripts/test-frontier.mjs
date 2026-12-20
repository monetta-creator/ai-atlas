// Pure tests for the Frontier map: the frontier rule, the view (pan and
// zoom), the dot layout, the address state, "what moved", the explainer, the
// email's strips and section, and the wiring around the page.
// No DB, no network. Run: node scripts/test-frontier.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BANDS, BAND_SIZE, EARLIER_LINKS, FAR_PX, FLAG_BRIEF, FLAG_FRONTIER, FRONTIER_RULE, LISTED_SCORE, MIN_SPAN, NEAR_PX, PICK_SCORE, SCORE_BARS, STRONG_SCORE,
  bandOf, buildLadders, ringBarLine, topPct, cellLayout, clampView, dayAt, dayIndex, frontierLines, isDay, isFrontier, leanText, levelOf, methodSections, panView, parseState, stateQuery, tally,
  tickDays, viewEnding, weekDots, zoomView,
} from '../lib/research/frontier/core.ts';
import { KEEP_SCORE, PICK_SCORE as BRIEF_PICK } from '../lib/research/preprint/core.ts';
import { TOPIC_SLUGS } from '../lib/research/preprint/topics.ts';
import { MAP_PATH, preprintMail } from '../lib/research/preprint/mail.ts';
import { STRIP_DAY, STRIP_H, laneStrip } from '../lib/newsletters/art.ts';
import { renderMailHtml, renderMailText } from '../lib/newsletters/layout.ts';
import { UNSUBSCRIBE_SLOT } from '../lib/newsletters/types.ts';
import { PUBLIC_API_PATHS, isMalformedDetailPath } from '../lib/route-shapes.ts';

let pass = 0;
let fail = 0;
function check(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); }
}
// A fixed pseudo-random stream, so a failing case can be run again.
let seed = 20261220;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const UUID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

console.log('the frontier rule:');
check('the map lists and picks at the same bars as Preprint', () => {
  assert.equal(LISTED_SCORE, KEEP_SCORE);
  assert.equal(PICK_SCORE, BRIEF_PICK);
  assert.deepEqual([...SCORE_BARS], [75, 70, 55]);
  assert.equal(STRONG_SCORE, 75);
});
check('a ring needs all three: score, standing in its topic, and novelty', () => {
  const { minScore: s, minStrength: t, minNoveltyPct: v } = FRONTIER_RULE;
  assert.equal(isFrontier(s, t, v), true);
  assert.equal(isFrontier(s - 1, 1, 1), false, 'a weak paper');
  assert.equal(isFrontier(100, t - 0.01, 1), false, 'not near the top of its topic');
  assert.equal(isFrontier(100, 1, v - 0.01), false, 'too like earlier work');
});
check('a paper with no novelty yet (not embedded) is never ringed', () => {
  assert.equal(isFrontier(99, 1, null), false);
});
check('the rule stays selective: top twentieth of a topic and the newest quarter', () => {
  assert.ok(FRONTIER_RULE.minStrength >= 0.95 && FRONTIER_RULE.minNoveltyPct >= 0.75 && FRONTIER_RULE.minScore >= STRONG_SCORE);
});

console.log('standing in a topic:');
const ladders = buildLadders([
  { topic: 'models', score: 88, n: 2 }, { topic: 'models', score: 78, n: 8 }, { topic: 'models', score: 75, n: 20 },
  { topic: 'models', score: 60, n: 70 }, { topic: 'models', score: 30, n: 100 }, { topic: 'voice', score: 75, n: 1 }, { topic: 'voice', score: 20, n: 999 },
]);
check('the ladder counts every scored paper but lists only scores on the map', () => {
  assert.deepEqual(ladders.models.map((x) => x[0]), [88, 78, 75, 60]);
  assert.equal(ladders.models[0][1], 2 / 200);
  assert.equal(ladders.models[2][1], 30 / 200);
});
check('ties count against the paper: a 75 shares its step with every other 75', () => {
  assert.equal(topPct(ladders.models, 75), 15);
  assert.equal(topPct(ladders.models, 78), 5);
  assert.equal(topPct(ladders.models, 88), 1);
});
check('a share is rounded up, never down, and never shown as 0%', () => {
  assert.equal(topPct(ladders.voice, 75), 1);
  assert.equal(topPct(buildLadders([{ topic: 't', score: 80, n: 7 }, { topic: 't', score: 10, n: 93 }]).t, 80), 7, 'exactly 7% stays 7');
  assert.equal(topPct(buildLadders([{ topic: 't', score: 80, n: 71 }, { topic: 't', score: 10, n: 929 }]).t, 80), 8, '7.1% is 8');
});
check('a score between two steps takes the step above it; nothing is said below the map or without a ladder', () => {
  assert.equal(topPct(ladders.models, 76), 5);
  assert.equal(topPct(ladders.models, 99), null);
  assert.equal(topPct(ladders.models, 30), null);
  assert.equal(topPct(ladders.models, null), null);
  assert.equal(topPct(undefined, 80), null);
});
check('the ring bar line names the lowest and highest bars and explains a small ringed dot', () => {
  const line = ringBarLine([{ label: 'Models', score: 75 }, { label: 'Voice', score: 75 }, { label: 'Vision', score: 75 }, { label: 'Agents', score: 80 }, { label: 'Agent security', score: 88 }]);
  assert.ok(line.includes('75 in 3 topics, Models among them, and at 88 in Agent security'), line);
  assert.ok(ringBarLine([{ label: 'Models', score: 75 }, { label: 'Voice', score: 75 }, { label: 'Agents', score: 80 }]).includes('75 in Models and Voice, and at 80 in Agents'));
  assert.ok(line.includes('small ringed dot'));
  assert.ok(ringBarLine([{ label: 'Models', score: 78 }, { label: 'Voice', score: 78 }]).includes('78 in every topic'));
  assert.ok(ringBarLine([]).startsWith('The ring is judged inside each topic'));
  assert.ok(!line.includes('\u2014'));
});

console.log('dots:');
check('five bands, each larger than the last, starting at the listing bar', () => {
  assert.equal(BANDS.length, 5);
  assert.equal(BANDS[0], LISTED_SCORE);
  assert.equal(BAND_SIZE.length, BANDS.length);
  for (let i = 1; i < BAND_SIZE.length; i += 1) assert.ok(BAND_SIZE[i] > BAND_SIZE[i - 1]);
});
check('bandOf steps exactly at each bar', () => {
  BANDS.forEach((b, i) => { assert.equal(bandOf(b), i, `at ${b}`); if (i > 0) assert.equal(bandOf(b - 1), i - 1, `under ${b}`); });
  assert.equal(bandOf(100), 4);
  assert.equal(bandOf(0), 0);
});
check('the two flags are separate bits', () => {
  assert.equal(FLAG_BRIEF & FLAG_FRONTIER, 0);
  assert.equal((FLAG_BRIEF | FLAG_FRONTIER) & FLAG_BRIEF, FLAG_BRIEF);
});

console.log('days:');
check('dayIndex and dayAt undo each other across months and a year end', () => {
  for (const [start, day] of [['2026-10-15', '2026-10-15'], ['2026-10-15', '2026-12-18'], ['2026-12-30', '2027-01-02'], ['2028-02-27', '2028-03-01']]) {
    const i = dayIndex(start, day);
    assert.equal(dayAt(start, i), day);
  }
  assert.equal(dayIndex('2026-10-15', '2026-10-16'), 1);
  assert.equal(dayIndex('2026-10-15', '2026-10-14'), -1);
  assert.equal(dayIndex('2028-02-28', '2028-03-01'), 2, 'a leap day counts');
});
check('isDay accepts only real YYYY-MM-DD strings', () => {
  assert.equal(isDay('2026-12-18'), true);
  for (const bad of ['2026-13-40', '18-12-2026', '2026-12-18T00:00', '', null, undefined, 20261218, '2026-12-1']) assert.equal(isDay(bad), false, String(bad));
});

console.log('the view:');
const TOTAL = 65;
check('clampView keeps the window inside the record and no narrower than the floor', () => {
  assert.deepEqual(clampView({ from: -10, to: 18 }, TOTAL), { from: 0, to: 28 });
  assert.deepEqual(clampView({ from: 50, to: 90 }, TOTAL), { from: 25, to: 65 });
  const tiny = clampView({ from: 10, to: 10.5 }, TOTAL);
  assert.ok(close(tiny.to - tiny.from, MIN_SPAN));
  assert.deepEqual(clampView({ from: -5, to: 500 }, TOTAL), { from: 0, to: TOTAL });
});
check('a record shorter than the floor shows whole', () => {
  assert.deepEqual(clampView({ from: 0, to: 1 }, 3), { from: 0, to: 3 });
  assert.deepEqual(zoomView({ from: 0, to: 3 }, 0.1, 0.5, 3), { from: 0, to: 3 });
});
check('zooming keeps the day under the pointer where it was', () => {
  const v = { from: 20, to: 48 };
  for (const at of [0.1, 0.5, 0.9]) {
    const pivot = v.from + (v.to - v.from) * at;
    const z = zoomView(v, 0.5, at, TOTAL);
    assert.ok(close(z.from + (z.to - z.from) * at, pivot), `at ${at}`);
    assert.ok(close(z.to - z.from, 14));
  }
});
check('zooming never leaves the record or passes its limits (500 random moves)', () => {
  let v = { from: 37, to: 65 };
  for (let i = 0; i < 500; i += 1) {
    v = rnd() < 0.6 ? zoomView(v, 0.3 + rnd() * 3, rnd(), TOTAL) : panView(v, (rnd() - 0.5) * 40, TOTAL);
    const span = v.to - v.from;
    assert.ok(v.from >= -1e-9 && v.to <= TOTAL + 1e-9, `step ${i}: ${JSON.stringify(v)}`);
    assert.ok(span >= MIN_SPAN - 1e-9 && span <= TOTAL + 1e-9, `step ${i}: span ${span}`);
    assert.ok(Number.isFinite(v.from) && Number.isFinite(v.to));
  }
});
check('panning keeps the width and stops at both ends', () => {
  const v = { from: 10, to: 38 };
  assert.deepEqual(panView(v, 5, TOTAL), { from: 15, to: 43 });
  assert.deepEqual(panView(v, -100, TOTAL), { from: 0, to: 28 });
  assert.deepEqual(panView(v, 100, TOTAL), { from: 37, to: 65 });
});
check('viewEnding ends on the day asked for', () => {
  assert.deepEqual(viewEnding(64, 28, TOTAL), { from: 37, to: 65 });
  assert.deepEqual(viewEnding(10, 28, TOTAL), { from: 0, to: 28 }, 'too near the start: the window slides');
});
check('three zoom levels, in order', () => {
  assert.ok(FAR_PX < NEAR_PX);
  assert.equal(levelOf(FAR_PX - 0.1), 'far');
  assert.equal(levelOf(FAR_PX), 'mid');
  assert.equal(levelOf(NEAR_PX - 0.1), 'mid');
  assert.equal(levelOf(NEAR_PX), 'near');
});
check('axis labels sit inside the view and never crowd', () => {
  for (const [v, ppd] of [[{ from: 37, to: 65 }, 25], [{ from: 0, to: 65 }, 10], [{ from: 58, to: 65 }, 100], [{ from: 0, to: 400 }, 2]]) {
    const ticks = tickDays(v, ppd);
    assert.ok(ticks.length >= 1 && ticks.length <= 20, `${ticks.length} ticks`);
    for (const d of ticks) assert.ok(d >= v.from && d < v.to);
    for (let i = 1; i < ticks.length; i += 1) assert.ok((ticks[i] - ticks[i - 1]) * ppd >= 96 - 1e-9);
  }
});

console.log('the layout:');
check('every paper of a cell gets its own place', () => {
  for (const n of [1, 2, 5, 9, 17, 40, 120]) {
    const c = cellLayout(n, 20, 40);
    assert.equal(c.at.length, n);
    assert.equal(new Set(c.at.map((p) => `${p.dx}:${p.dy}`)).size, n, `${n} dots`);
  }
});
check('dots stay inside their lane, however busy the day', () => {
  for (const laneH of [34, 40, 48, 80]) for (const cellW of [8, 20, 46, 100, 200]) for (const n of [1, 6, 30, 200]) {
    const c = cellLayout(n, cellW, laneH);
    for (const p of c.at) assert.ok(Math.abs(p.dy * c.pitch) + c.r <= laneH / 2 + c.r, `lane ${laneH} cell ${cellW} n ${n}`);
    assert.ok(c.rows >= 1);
  }
});
check('a busy day gets a finer screen, not a wider one', () => {
  const calm = cellLayout(4, 20, 40);
  const busy = cellLayout(60, 20, 40);
  assert.ok(busy.r < calm.r && busy.pitch < calm.pitch);
  assert.ok(busy.r >= 0.89, `dots never vanish: ${busy.r}`);
});
check('dots grow with zoom up to a limit', () => {
  assert.ok(cellLayout(1, 60, 40).r > cellLayout(1, 20, 40).r);
  assert.equal(cellLayout(1, 500, 80).r, 7);
  assert.equal(cellLayout(1, 5, 40).r, 1.5);
});
check('weekDots: every paper is counted once, in its own topic and week', () => {
  const dots = [];
  for (let i = 0; i < 400; i += 1) dots.push([UUID(i), Math.floor(rnd() * 63), 55 + Math.floor(rnd() * 45), Math.floor(rnd() * 14), Math.floor(rnd() * 4), '']);
  const weeks = weekDots(dots);
  assert.equal(weeks.reduce((n, w) => n + w.n, 0), dots.length);
  assert.equal(weeks.reduce((n, w) => n + w.brief, 0), dots.filter((d) => d[4] & FLAG_BRIEF).length);
  assert.equal(weeks.reduce((n, w) => n + w.frontier, 0), dots.filter((d) => d[4] & FLAG_FRONTIER).length);
  for (const w of weeks) {
    const mine = dots.filter((d) => d[3] === w.topic && Math.floor(d[1] / 7) === w.week);
    assert.equal(mine.length, w.n);
    assert.equal(w.mean, Math.round(mine.reduce((s, d) => s + d[2], 0) / mine.length));
  }
  assert.deepEqual(weekDots([]), []);
});

console.log('the address:');
const slugs = [...TOPIC_SLUGS];
check('an empty address is the default view', () => {
  assert.deepEqual(parseState({}, slugs), { by: 'topics', min: 75, topic: null, question: null, paper: null, day: null, from: null, to: null });
  assert.equal(stateQuery(parseState({}, slugs)), '');
});
check('every part of the state survives a round trip', () => {
  const s = { by: 'questions', min: 55, topic: 'agents', question: UUID(1), paper: UUID(2), day: '2026-12-18', from: '2026-11-01', to: '2026-12-01' };
  const query = stateQuery(s);
  assert.deepEqual(parseState(Object.fromEntries(new URLSearchParams(query)), slugs), s);
});
check('junk in the address is dropped, never trusted', () => {
  const s = parseState({ by: '<script>', min: '9999', topic: 'not-a-topic', paper: "'; drop table papers; --", question: '123', day: 'tomorrow', from: '2026-99-99', to: ['2026-12-01', 'x'] }, slugs);
  assert.deepEqual(s, { by: 'topics', min: 75, topic: null, question: null, paper: null, day: null, from: null, to: '2026-12-01' });
});
check('a repeated parameter takes its first value, and ids are lower-cased', () => {
  const s = parseState({ paper: [UUID(7).toUpperCase(), UUID(8)], min: ['70', '55'] }, slugs);
  assert.equal(s.paper, UUID(7));
  assert.equal(s.min, 70);
});

console.log('what moved:');
const topic = (slug, label, recent, trend) => ({ slug, label, recent, before: recent, trend });
const day = (over = {}) => ({
  topics: [topic('agents', 'Agents', 40, 'steady'), topic('agent-security', 'Agent security', 75, 'steady'), topic('voice', 'Voice', 3, 'steady')],
  questions: [{ id: UUID(50), question: 'Do agent teams beat one agent?', side_a: 'Teams win', side_b: 'One agent is enough', a: 3, b: 9, mid: 1 }],
  frontier: [{ id: UUID(60), topic: 'agents', score: 88, line: 'A single agent matched a team on new models' }],
  counts: { listed: 300, strong: 60, frontier: 11 },
  ...over,
});
check('at most three lines, each a full sentence with no em dash', () => {
  const lines = frontierLines(day(), null);
  assert.equal(lines.length, 3);
  for (const l of lines) { assert.match(l.text, /[.!?]$/); assert.ok(!/\u2014/.test(l.text)); assert.ok(!/\s{2,}/.test(l.text)); }
});
check('with nothing trending it names the biggest topic and says the mix is steady', () => {
  const [first] = frontierLines(day(), null);
  assert.match(first.text, /^Agent security draws the most strong work \(75 papers in two weeks\)/);
  assert.match(first.text, /steady/);
  assert.equal(first.topic, 'agent-security');
});
check('a topic picking up leads, and a cooling one is named beside it', () => {
  const now = day({ topics: [topic('agents', 'Agents', 40, 'up'), topic('voice', 'Voice', 3, 'down'), topic('coding', 'Coding', 9, 'steady')] });
  const [first] = frontierLines(now, null);
  assert.match(first.text, /^Agents is picking up: 40 strong papers in two weeks, while voice cools\.$/);
  assert.equal(first.topic, 'agents');
});
check('only cooling: it says so and still names the leader', () => {
  const now = day({ topics: [topic('agents', 'Agents', 40, 'steady'), topic('voice', 'Voice', 3, 'down')] });
  assert.match(frontierLines(now, null)[0].text, /^Voice is cooling off\. Agents still draws the most strong work\.$/);
});
check('the question line gives the lean with its count', () => {
  const q = frontierLines(day(), null)[1];
  assert.match(q.text, /Do agent teams beat one agent\? The evidence leans toward "one agent is enough" \(9 to 3\)\./);
  assert.equal(q.question, UUID(50));
});
check('a question that gained papers since the last snapshot says so', () => {
  const prev = day({ questions: [{ id: UUID(50), question: 'Do agent teams beat one agent?', side_a: 'Teams win', side_b: 'One agent is enough', a: 3, b: 8, mid: 1 }] });
  assert.match(frontierLines(day(), prev)[1].text, /^A new paper on an open question\. /);
  const prev2 = day({ questions: [{ id: UUID(50), question: 'x', side_a: 'a', side_b: 'b', a: 2, b: 7, mid: 1 }] });
  assert.match(frontierLines(day(), prev2)[1].text, /^3 new papers on an open question\. /);
});
check('a question new since the last snapshot is not counted as a gain', () => {
  const prev = day({ questions: [] });
  assert.ok(!/new paper/.test(frontierLines(day(), prev)[1].text));
});
check('the frontier line names the strongest paper the brief has not already covered', () => {
  const now = day({ frontier: [{ id: UUID(60), topic: 'agents', score: 88, line: 'Covered in the brief' }, { id: UUID(61), topic: 'coding', score: 80, line: 'Tests written first cut agent errors' }] });
  const l = frontierLines(now, null, [UUID(60)])[2];
  assert.equal(l.paper, UUID(61));
  assert.match(l.text, /^11 papers this week broke new ground\. The strongest: Tests written first cut agent errors\.$/);
});
check('one ringed paper reads as one', () => {
  const l = frontierLines(day({ counts: { listed: 1, strong: 1, frontier: 1 } }), null)[2];
  assert.match(l.text, /^One paper this week broke new ground\./);
});
check('rebuilt days (no questions) and empty days give fewer lines, never a broken one', () => {
  assert.equal(frontierLines(day({ questions: null }), null).length, 2);
  assert.deepEqual(frontierLines({ topics: [], questions: null, frontier: [], counts: { listed: 0, strong: 0, frontier: 0 } }, null), []);
  assert.equal(frontierLines(day({ frontier: [] }), null).length, 2);
});
check('leanText leans only at three to one, like the open-questions page', () => {
  const q = { side_a: 'Yes', side_b: 'No' };
  assert.equal(leanText({ ...q, a: 6, b: 2 }), 'leans toward "yes" (6 to 2)');
  assert.equal(leanText({ ...q, a: 2, b: 6 }), 'leans toward "no" (6 to 2)');
  assert.equal(leanText({ ...q, a: 5, b: 2 }), 'is split (5 to 2)');
  assert.equal(leanText({ ...q, a: 3, b: 0 }), 'leans toward "yes" (3 to 0)');
});
check('tally counts each side', () => {
  assert.deepEqual(tally([{ side: 'a' }, { side: 'a' }, { side: 'b' }, { side: 'between' }]), { a: 2, b: 1, mid: 1 });
});

console.log('the explainer:');
const stats = { scored: 30706, listed: 10473, strong: 1795, frontier: 157, shareAtPick: 0.1257, first: 'October 15, 2026', topics: 14, ringBars: [{ label: 'Models', score: 75 }, { label: 'Agent security', score: 88 }] };
const method = methodSections(stats);
const methodText = method.flatMap((s) => [s.heading, ...s.body]).join('\n');
check('it covers what a person needs to explain the map', () => {
  for (const word of ['arXiv', 'score', 'yellow', 'ring', 'embedding', 'Earlier work', 'questions', 'cannot tell you']) assert.ok(methodText.toLowerCase().includes(word.toLowerCase()), word);
  assert.ok(method.length >= 7);
  for (const s of method) { assert.ok(s.heading.length > 3); assert.ok(s.body.length >= 1); for (const b of s.body) assert.ok(b.length > 40); }
});
check('its numbers are the code\'s own', () => {
  assert.ok(methodText.includes(`needs ${LISTED_SCORE} to be on the map, ${PICK_SCORE} to be considered for the daily brief, and ${STRONG_SCORE} to show by default`));
  assert.ok(methodText.includes(`scored ${FRONTIER_RULE.minScore} or more`));
  assert.ok(methodText.includes(`no more than ${Math.round((1 - FRONTIER_RULE.minStrength) * 100)}% of the papers on its own topic scored higher`));
  assert.ok(methodText.includes('75 in Models, and at 88 in Agent security'));
  assert.ok(methodText.includes(`than ${Math.round(FRONTIER_RULE.minNoveltyPct * 100)}% of the papers posted the same week`));
  assert.ok(methodText.includes(`${EARLIER_LINKS} closest papers`));
  assert.ok(methodText.includes(BANDS.join(', ')));
});
check('it quotes the live counts, formatted', () => {
  assert.ok(methodText.includes('10,473 papers since October 15, 2026'));
  assert.ok(methodText.includes('30,706'));
  assert.ok(methodText.includes('13% of papers read reached 70'));
  assert.ok(methodText.includes('157 papers carry the ring today'));
});
check('it says plainly what the map is not', () => {
  assert.ok(methodText.includes('not for all of AI'));
  assert.ok(methodText.includes('not papers it cites'));
  assert.ok(/no person|by a person/i.test(methodText));
});
check('plain words: no em dash, no shouting, no jargon left unexplained', () => {
  assert.ok(!/\u2014/.test(methodText));
  assert.ok(!/\b[A-Z]{4,}\b/.test(methodText.replace(/arXiv/g, '')), 'an all-capitals word');
  for (const jargon of ['cosine', 'percentile', 'cume_dist', 'z-test', 'vector', 'HNSW']) assert.ok(!methodText.includes(jargon), jargon);
});

console.log('the email:');
check('a strip draws one circle per paper in range, the picks in yellow', () => {
  const dots = [{ day: 0, score: 90, pick: false }, { day: 0, score: 76, pick: false }, { day: 27, score: 80, pick: true }, { day: 28, score: 99, pick: false }, { day: -1, score: 99, pick: false }];
  const svg = laneStrip(dots, 28);
  assert.equal((svg.match(/<circle/g) ?? []).length, 3, 'out-of-range days are left out');
  assert.equal((svg.match(/#ffcf24/g) ?? []).length, 1);
  assert.ok(svg.includes(`viewBox="0 0 ${28 * STRIP_DAY} ${STRIP_H}"`));
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
});
check('a strip keeps a busy day inside the strip', () => {
  const svg = laneStrip(Array.from({ length: 14 }, (_, i) => ({ day: 3, score: 75 + i, pick: false })), 28);
  const ys = [...svg.matchAll(/cy="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.equal(ys.length, 14);
  for (const y of ys) assert.ok(y >= 4 && y <= STRIP_H - 4, `y ${y}`);
});
check('an empty lane is still a valid picture', () => {
  assert.match(laneStrip([], 28), /^<svg[^>]+><rect[^>]+\/><\/svg>$/);
});
const item = (n) => ({ headline: `Headline ${n}`, takeaway: `Takeaway ${n}.`, why: `Why ${n}.`, but: `But ${n}.`, topics: ['agents'], links: [{ label: 'Paper', url: `https://arxiv.org/abs/2612.0000${n}` }], paper_id: UUID(n) });
const issue = { day: '2026-12-18', items: [item(1), item(2)] };
const image = (cid) => ({ cid, filename: `${cid}.png`, type: 'image/png', base64: 'AAAA' });
const section = {
  lines: [{ text: 'Agents is picking up: 40 strong papers in two weeks.', topic: 'agents' }, { text: 'Do agent teams beat one agent? The evidence is split (5 to 6).', question: UUID(50) }, { text: '11 papers this week broke new ground. The strongest: one.', paper: UUID(61) }],
  lanes: [{ label: 'Agent security', count: 177, image: image('frontier-agent-security') }, { label: 'Agents', count: 136, image: image('frontier-agents') }],
  axis: ['Nov 21', 'Dec 5', 'Dec 18'],
};
const ORIGIN = 'https://halftone.example.invalid';
check('without the frontier section the email is the brief alone, as before', () => {
  const m = preprintMail(issue, ORIGIN, null, null);
  assert.ok(!m.html.includes('On the frontier today') && !m.html.includes('The frontier map') && !m.html.includes('On the map'));
  assert.ok(m.html.includes('Past Issues and Topics'));
  assert.equal(m.images, undefined);
});
check('with it: the three lines, the map rows, and the button to the map as of that day', () => {
  const m = preprintMail(issue, `${ORIGIN}/`, { image: image('preprint'), papers: 3421 }, section);
  assert.ok(m.html.indexOf('On the frontier today') < m.html.indexOf('Headline 1'), 'the lines come before the items');
  assert.ok(m.html.indexOf('The frontier map') > m.html.indexOf('Headline 2'), 'the map comes after them');
  const words = m.html.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"');
  for (const l of section.lines) assert.ok(words.includes(l.text), l.text);
  assert.ok(m.html.includes(`href="${ORIGIN}${MAP_PATH}?day=2026-12-18"`), 'the button');
  assert.ok(m.html.includes('Open the Frontier Map'));
  assert.ok(m.html.includes('Past issues and topics'), 'the old link is still there');
  assert.ok(m.html.includes('>Agent security</td>') && m.html.includes('>177</td>'));
  for (const a of section.axis) assert.ok(m.html.includes(`>${a}</td>`));
});
check('each line and each item links to its own place on the map', () => {
  const m = preprintMail(issue, ORIGIN, null, section);
  assert.ok(m.html.includes(`${MAP_PATH}?topic=agents&amp;day=2026-12-18`));
  assert.ok(m.html.includes(`${MAP_PATH}?by=questions&amp;question=${UUID(50)}`));
  assert.ok(m.html.includes(`${MAP_PATH}?paper=${UUID(61)}`));
  assert.ok(m.html.includes(`${MAP_PATH}?paper=${UUID(1)}&amp;day=2026-12-18`));
  assert.equal((m.html.match(/>On the map</g) ?? []).length, 2);
});
check('every strip travels inside the message, and the HTML points at each', () => {
  const m = preprintMail(issue, ORIGIN, { image: image('preprint'), papers: 3421 }, section);
  assert.deepEqual(m.images.map((i) => i.cid), ['preprint', 'frontier-agent-security', 'frontier-agents']);
  for (const i of m.images) assert.ok(m.html.includes(`cid:${i.cid}`), i.cid);
  assert.ok(!/<img[^>]+src="https?:/.test(m.html), 'no picture is fetched from a server');
});
check('the plain-text email carries the same lines and links', () => {
  const m = preprintMail(issue, ORIGIN, null, section);
  assert.ok(m.text.includes('On the frontier today'));
  assert.ok(m.text.includes('- Agents is picking up: 40 strong papers in two weeks.'));
  assert.ok(m.text.includes('- Agent security: 177'));
  assert.ok(m.text.includes(`Open the Frontier Map: ${ORIGIN}${MAP_PATH}?day=2026-12-18`));
  assert.ok(m.text.includes(`Past issues and topics: ${ORIGIN}/research`));
});
check('the unsubscribe link is written once in each version, and nothing has an em dash', () => {
  const m = preprintMail(issue, ORIGIN, { image: image('preprint'), papers: 3421 }, section);
  assert.equal(m.html.split(UNSUBSCRIBE_SLOT).length - 1, 1);
  assert.equal(m.text.split(UNSUBSCRIBE_SLOT).length - 1, 1);
  assert.ok(!/\u2014/.test(m.html + m.text));
});
check('email rules hold in the new parts: tables, no flex, grid, variables or rounded corners', () => {
  const m = preprintMail(issue, ORIGIN, { image: image('preprint'), papers: 3421 }, section);
  for (const banned of ['display:flex', 'display:grid', 'var(--', 'border-radius', '<script', 'position:']) assert.ok(!m.html.includes(banned), banned);
});
check('text from the database cannot break out of the email', () => {
  const evil = { theme: 'blue', name: 'Preprint', dateline: 'd', strap: 's', items: [],
    standing: { title: '<b>t</b>', points: [{ text: '<img src=x onerror=1>"', link: { label: '<i>go</i>', href: 'javascript:alert(1)' } }] },
    chart: { title: 'm', intro: '<script>1</script>', rows: [{ label: '<u>lane</u>', count: 3, image: image('a"b') }], axis: ['<a>', 'b', 'c'], key: '"k"' } };
  const html = renderMailHtml(evil);
  for (const raw of ['<img src=x', '<script>1', '<u>lane', '<i>go', 'javascript:', '<b>t</b>']) assert.ok(!html.includes(raw), raw);
  assert.ok(html.includes('&lt;u&gt;lane&lt;/u&gt;'));
  assert.ok(!renderMailText(evil).includes('javascript:'));
});
check('a section with nothing in it draws nothing', () => {
  const m = preprintMail(issue, ORIGIN, null, { lines: [], lanes: [], axis: [] });
  assert.ok(!m.html.includes('On the frontier today') && !m.html.includes('The frontier map'));
  assert.ok(m.html.includes('Open the Frontier Map'), 'the map is still linked');
});

console.log('wiring:');
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
check('the proxy treats /research/frontier as a page, not a malformed paper id', () => {
  assert.equal(isMalformedDetailPath('/research/frontier'), false);
  assert.equal(isMalformedDetailPath('/research/not-a-uuid'), true, 'the rule itself still works');
});
check('the two data routes are reachable without a session and exempted with a reason', () => {
  for (const p of ['/api/research/frontier', '/api/research/frontier/paper']) {
    assert.ok(PUBLIC_API_PATHS.includes(p), p);
    assert.ok(read('scripts/test-api-gates.mjs').includes(`'${p}':`), `${p} has no EXEMPT reason`);
  }
});
check('Research lists Frontier, and the page has its explainer entry', () => {
  assert.match(read('lib/nav.ts'), /href: '\/research\/frontier', label: 'Frontier', access: 'public'/);
  assert.ok(read('lib/page-info-b.ts').includes("'/research/frontier': {"));
});
check('the data routes return only published fields', () => {
  const data = read('lib/data/frontier.ts');
  const sql = data.replace(/^\s*\/\/.*$/gm, '');
  for (const banned of ['review_note', 'rigor_prior', 'raw_content', 'i.notes', 'agent_', 'triage_reason']) assert.ok(!sql.includes(banned), banned);
  assert.ok((data.match(/\$\{SHOWN\}/g) ?? []).length >= 5, 'every paper read applies the kept-and-not-hidden test');
});
check('every fr- class the components use has a style rule', () => {
  const css = read('app/styles/preprint.css');
  const used = new Set();
  for (const f of ['components/research/frontier/FrontierMap.tsx', 'components/research/frontier/FrontierMethod.tsx', 'app/research/frontier/page.tsx']) {
    for (const m of read(f).matchAll(/className="([^"]+)"/g)) for (const c of m[1].split(/\s+/)) if (c.startsWith('fr-') || c === 'fr') used.add(c);
  }
  assert.ok(used.size > 30, `${used.size} classes found`);
  const missing = [...used].filter((c) => c !== 'fr-page' && !new RegExp(`\\.${c}(?![\\w-])`).test(css));
  assert.deepEqual(missing, []);
});
check('the canvas reads colours the stylesheet defines, in light and both dark blocks', () => {
  const css = read('app/styles/preprint.css');
  const asked = [...read('components/research/frontier/draw.ts').matchAll(/`(--fr-b)\$\{i\}`|'(--fr-[a-z0-9]+)'/g)].flatMap((m) => (m[1] ? [0, 1, 2, 3, 4].map((i) => `--fr-b${i}`) : [m[2]]));
  assert.ok(asked.length >= 12);
  for (const v of asked) assert.ok(css.includes(`${v}:`), v);
  const dark = css.split('\n').filter((l) => l.includes('.fr {') && l.includes('dark'));
  assert.equal(dark.length, 2, 'both dark blocks');
  assert.equal(dark[0].replace(/^.*\.fr \{/, ''), dark[1].replace(/^.*\.fr \{/, '').replace(/\s*\}\s*$/, ''), 'the two dark blocks match');
});
check('the engine places and snapshots before the email, and neither can stop it', () => {
  const eng = read('lib/research/engine.ts');
  const brief = eng.slice(eng.indexOf("if (run.step === 'brief')"), eng.indexOf("await step('analyze')"));
  const place = brief.indexOf('refreshFrontier(');
  const snap = brief.indexOf('saveTodaysFrontier(');
  const send = brief.indexOf('deliverPreprint(');
  assert.ok(place > 0 && snap > place && send > snap, 'order: place, snapshot, send');
  assert.match(brief, /refreshFrontier\([^)]*\)\.catch/);
  assert.match(brief, /saveTodaysFrontier\([^)]*\)\.catch/);
});
check('no model is called anywhere in the frontier code', () => {
  for (const f of ['lib/mutations/frontier.ts', 'lib/data/frontier.ts', 'lib/research/frontier/core.ts', 'lib/research/frontier/snapshot.ts']) {
    assert.ok(!/runStructured|routedStructured|anthropic|openrouter|recordApiCall/i.test(read(f)), f);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
