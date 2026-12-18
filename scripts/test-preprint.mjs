// Pure tests for Preprint (the daily research brief): the arXiv window, the
// picking rules, the length and number checks, links, and the email.
// No DB, no network. Run: node scripts/test-preprint.mjs
import assert from 'node:assert/strict';
import { pullSince, pullShouldWait, shiftDay, windowStart, MAX_LOOKBACK_DAYS } from '../lib/research/window.ts';
import {
  arrangePicks, cleanItem, isComplete, issueStrap, overLimit, ownLinks, paperLinks, quoteInSource, readMinutes,
  unsupportedNumbers, wordCount, ISSUE_SIZE, ITEM_FIELDS, MAX_PER_TOPIC, WORD_LIMITS,
} from '../lib/research/preprint/core.ts';
import { TOPICS, TOPIC_SLUGS, isTopicSlug, topicLabel } from '../lib/research/preprint/topics.ts';
import * as prompts from '../lib/research/preprint/prompts.ts';
import { dotCaption, preprintMail } from '../lib/research/preprint/mail.ts';
import { cleanPlacements, cleanQuestion, fieldHeadline, isOpen, leanOf, MAX_PAPERS, packCell, trendOf } from '../lib/research/preprint/questions-core.ts';
import { UNSUBSCRIBE_SLOT } from '../lib/newsletters/types.ts';

let pass = 0;
let fail = 0;
function check(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); }
}

console.log('arXiv window:');

// Submissions up to 18:00 or 19:00 UTC are announced at 00:00 or 01:00 UTC the
// next day, Sunday to Thursday ET; the first run that can see one is the next
// weekday run after that.
function firstRunThatSees(submitted) {
  const d = new Date(submitted);
  const cutoff = new Date(d);
  cutoff.setUTCHours(19, 0, 0, 0);
  const batch = new Date(d < cutoff ? d : d.getTime() + 86_400_000); // the 14:00 ET deadline it makes
  while ([0, 6].includes(batch.getUTCDay())) batch.setUTCDate(batch.getUTCDate() + 1);
  const announced = new Date(batch);
  if (announced.getUTCDay() === 5) announced.setUTCDate(announced.getUTCDate() + 2); // Friday's batch goes out Sunday night
  const run = new Date(announced.getTime() + 86_400_000);
  while ([0, 6].includes(run.getUTCDay())) run.setUTCDate(run.getUTCDate() + 1);
  return run.toISOString().slice(0, 10);
}

check('every hour of a month is inside the window of the first run that can see it', () => {
  for (let h = 0; h < 24 * 35; h += 1) {
    const t = new Date(Date.UTC(2026, 10, 2, h));
    const day = firstRunThatSees(t);
    const submitted = t.toISOString().slice(0, 10);
    assert.ok(windowStart(day) <= submitted, `${t.toISOString()} first seen ${day}, window from ${windowStart(day)}`);
  }
});
check('Tuesday reaches back over the weekend', () => assert.equal(pullSince('2026-12-15', '2026-12-14'), '2026-12-11'));
check('Wednesday after a good Tuesday reaches back two days', () => assert.equal(pullSince('2026-12-16', '2026-12-15'), '2026-12-14'));
check('a failed day is covered by the next good one', () => {
  // 2026-12-08 and 12-09 were lost to arXiv refusals; 12-10 must reach 12-04.
  assert.equal(pullSince('2026-12-10', '2026-12-07'), windowStart('2026-12-08'));
  assert.ok(pullSince('2026-12-10', '2026-12-07') <= '2026-12-07');
});
check('a Friday failure is covered on Monday', () => assert.ok(pullSince('2026-12-14', '2026-12-10') <= windowStart('2026-12-11')));
check('a long outage stops at the floor', () => assert.equal(pullSince('2026-12-18', '2026-09-01'), shiftDay('2026-12-18', -MAX_LOOKBACK_DAYS)));
check('no good day on record reaches the floor', () => assert.equal(pullSince('2026-12-18', null), shiftDay('2026-12-18', -MAX_LOOKBACK_DAYS)));
check('a re-run on a day already pulled keeps its own window', () => assert.equal(pullSince('2026-12-16', '2026-12-16'), windowStart('2026-12-16')));
check('a failing pull waits in the morning, not in the afternoon', () => {
  assert.equal(pullShouldWait(10), true); assert.equal(pullShouldWait(11), true); assert.equal(pullShouldWait(13), false);
});

console.log('picking:');
const c = (id, topic, score = 80) => ({ id, topic, score });

check('at most two on one topic among the five that run', () => {
  const ranked = [c('1', 'agents'), c('2', 'agents'), c('3', 'agents'), c('4', 'coding'), c('5', 'vision'), c('6', 'cost-speed'), c('7', 'work')];
  const order = arrangePicks(ranked, ranked);
  const lead = order.slice(0, ISSUE_SIZE);
  assert.equal(lead.filter((x) => x.topic === 'agents').length, MAX_PER_TOPIC);
  assert.deepEqual(lead.map((x) => x.id), ['1', '2', '4', '5', '6']);
  assert.deepEqual(order.slice(5).map((x) => x.id), ['7', '3'], 'the third on a topic waits behind the rest');
});
check('the topic cap bends before an unchosen paper gets in', () => {
  // 2026-12-18: the cap dropped two picks and raw score filled in a gene paper.
  const ranked = [c('1', 'agents'), c('2', 'agents'), c('3', 'agents'), c('4', 'agents'), c('5', 'coding')];
  const lead = arrangePicks(ranked, [...ranked, c('gene', 'data', 99)]).slice(0, ISSUE_SIZE);
  assert.ok(!lead.some((x) => x.id === 'gene'));
});
check('the visual pick takes the last slot when none of the five is one', () => {
  const ranked = [c('1', 'agents'), c('2', 'coding'), c('3', 'work'), c('4', 'models'), c('5', 'voice')];
  const order = arrangePicks(ranked, ranked, c('9', 'documents', 71));
  assert.equal(order[4].id, '9');
  assert.equal(order[5].id, '5', 'the one it replaced is the first spare');
  assert.equal(new Set(order.map((x) => x.id)).size, order.length);
});
check('a visual pick already lower in the list moves up once', () => {
  const ranked = [c('1', 'agents'), c('2', 'coding'), c('3', 'work'), c('4', 'models'), c('5', 'voice'), c('6', 'vision')];
  assert.deepEqual(arrangePicks(ranked, ranked, c('6', 'vision')).map((x) => x.id), ['1', '2', '3', '4', '6', '5']);
});
check('no visual pick, a weak one, or one already running: the five stand', () => {
  const ranked = [c('1', 'agents'), c('2', 'coding'), c('3', 'work'), c('4', 'models'), c('5', 'voice')];
  const ids = (v) => arrangePicks(ranked, ranked, v).slice(0, 5).map((x) => x.id);
  assert.deepEqual(ids(null), ['1', '2', '3', '4', '5']);
  assert.deepEqual(ids(c('9', 'vision', 60)), ['1', '2', '3', '4', '5']);
  assert.deepEqual(ids(c('2', 'coding')), ['1', '2', '3', '4', '5']);
});
check('below the bar or off topic is never picked', () => assert.deepEqual(arrangePicks([c('1', 'agents', 69), c('2', 'other', 95)], []), []));
check('a repeated or invented pick cannot double a paper', () => {
  const ranked = [c('1', 'agents'), c('1', 'agents'), c('2', 'coding')];
  assert.deepEqual(arrangePicks(ranked, ranked).map((x) => x.id), ['1', '2']);
});
check('a short pick list is filled from the pool by score', () => {
  const order = arrangePicks([c('1', 'agents')], [c('2', 'coding', 75), c('3', 'work', 90)]);
  assert.deepEqual(order.map((x) => x.id), ['1', '3', '2']);
});

console.log('text rules:');
const good = {
  headline: 'One well-tuned agent matches or beats a team',
  takeaway: 'On the newest models tested, a single agent matched or beat every team.',
  why: 'Extra agents add cost and delay. Start with one.',
  but: 'Agent teams still won on older models.',
};
check('cleanItem strips labels, em dashes and a headline full stop', () => {
  const x = cleanItem({ headline: 'agents fail \u2014 quietly.', takeaway: 'The takeaway: it works', why: 'Why it matters: test  it', but: 'Yes, but: one model only' });
  assert.deepEqual(x, { headline: 'Agents fail, quietly', takeaway: 'It works.', why: 'Test it.', but: 'One model only.' });
});
check('missing fields read as incomplete, not as a crash', () => {
  assert.equal(isComplete(cleanItem({ headline: 'Only a headline here' })), false);
  assert.equal(isComplete(good), true);
});
check('limits: soft is asked for, hard is enforced', () => {
  for (const f of ITEM_FIELDS) {
    const words = (n) => Array(n).fill('word').join(' ');
    const at = (n) => ({ ...good, [f]: words(n) });
    assert.deepEqual(overLimit(at(WORD_LIMITS[f].soft)), []);
    assert.deepEqual(overLimit(at(WORD_LIMITS[f].soft + 1)), [f]);
    assert.deepEqual(overLimit(at(WORD_LIMITS[f].hard), 'hard'), []);
    assert.deepEqual(overLimit(at(WORD_LIMITS[f].hard + 1), 'hard'), [f]);
  }
});
check('wordCount of nothing is zero', () => { assert.equal(wordCount('  '), 0); assert.equal(wordCount('a b'), 2); });

console.log('facts:');
const paper = 'Detectors reach at most 62.9% accuracy; eight methods reach at least 94.4%. We ran 7,199 episodes and 171 of 286 runs. The rate was 0.339.';
check('stated, rounded, comma and fraction numbers all pass', () => {
  assert.deepEqual(unsupportedNumbers('63% and 94%, 7199 episodes, 171 of 286, about 34%', paper), []);
});
check('a number the paper never gives is caught', () => {
  assert.deepEqual(unsupportedNumbers('accuracy of 71% in 12 tests', paper), ['71', '12']);
});
check('rounding does not stretch', () => assert.deepEqual(unsupportedNumbers('62%', paper), ['62']));
check('a real quote counts, whatever its punctuation', () => {
  assert.ok(quoteInSource('Eight methods reach at least 94.4%.', paper));
  assert.ok(quoteInSource('... We ran 7,199 episodes and 171 of 286 runs. The rate ...', paper));
});
check('an invented or tiny quote does not', () => {
  assert.equal(quoteInSource('the method fails on every single benchmark we tried', paper), false);
  assert.equal(quoteInSource('at most', paper), false);
});

console.log('links:');
check('links in the abstract or comment are the authors own', () => {
  assert.deepEqual(ownLinks('Data: \\href{https://www.modelscope.cn/datasets/a/HiTRI}{ModelScope}.', 'Code: https://github.com/a/b.', ''), [
    { label: 'Dataset', url: 'https://www.modelscope.cn/datasets/a/HiTRI' }, { label: 'Code', url: 'https://github.com/a/b' },
  ]);
});
check('a repository the paper only cites is not offered', () => {
  assert.deepEqual(ownLinks('', '', 'We compare with the protocol of Smith et al. [12] https://github.com/coinbase/x402 and others.'), []);
});
check('a body link right after a claim of ownership is', () => {
  assert.deepEqual(ownLinks('', '', 'Our code is available at https://github.com/a/b.'), [{ label: 'Code', url: 'https://github.com/a/b' }]);
});
check('a host root or an unknown host is dropped', () => {
  assert.deepEqual(ownLinks('https://github.com/ https://github.com/solo https://evil.example/a/b javascript:alert(1)', '', ''), []);
});
check('paper links', () => {
  assert.deepEqual(paperLinks('2612.1', 'x').map((l) => l.url), ['https://arxiv.org/abs/2612.1', 'https://arxiv.org/pdf/2612.1']);
  assert.deepEqual(paperLinks(null, 'https://nber.org/p'), [{ label: 'Paper', url: 'https://nber.org/p' }]);
});

console.log('topics and prompts:');
check('slugs are unique, url-safe and labelled', () => {
  assert.equal(new Set(TOPIC_SLUGS).size, TOPICS.length);
  for (const t of TOPICS) { assert.match(t.slug, /^[a-z-]+$/); assert.ok(t.label && t.about.endsWith('.')); }
  assert.equal(isTopicSlug('other'), false);
  assert.equal(topicLabel('gone'), 'gone');
});
check('every prompt forbids em dashes, holds none, and never mentions the argument map', () => {
  const all = { ...prompts, pick: prompts.pickSystem('more voice') };
  for (const [k, v] of Object.entries(all)) {
    if (typeof v !== 'string') continue;
    assert.ok(!v.includes('\u2014'), `${k} has an em dash`);
    assert.ok(!/argument map|claim code/i.test(v), k);
    // These return numbers or verdicts, never words a reader sees.
    if (!['READER', 'pick', 'CHECK_SYSTEM', 'SHORTLIST_SYSTEM'].includes(k)) assert.match(v, /em dash/, k);
  }
});
check('steering reaches the picker, and blank steering adds nothing', () => {
  assert.match(prompts.pickSystem('more voice'), /more voice/);
  assert.ok(!/also asked/.test(prompts.pickSystem('  ')));
});
check('the example items obey the limits they teach', () => {
  const items = prompts.ITEM_SYSTEM.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
  assert.ok(items.length >= 3);
  for (const i of items) assert.deepEqual(overLimit(i, 'hard'), [], i.headline);
});

console.log('email:');
const issue = {
  day: '2026-12-18',
  items: [{ ...good, headline: 'Agents <b>fail</b> & recover', topics: ['agents', 'cost-speed'], links: [...paperLinks('2612.28759', ''), { label: 'Bad', url: 'javascript:alert(1)' }] }],
};
const mail = preprintMail(issue, 'https://atlas.example/');
check('carries the whole item, in html and in text', () => {
  for (const part of [mail.html, mail.text]) for (const t of [good.takeaway, good.why, good.but]) assert.ok(part.includes(t));
  assert.match(mail.text, /The takeaway:/); assert.match(mail.html, /Why it matters/); assert.match(mail.html, /Yes, but/);
});
check('escapes model text and drops unsafe links', () => {
  assert.ok(mail.html.includes('Agents &lt;b&gt;fail&lt;/b&gt; &amp; recover'));
  assert.ok(!mail.html.includes('javascript:'));
});
check('links go to the paper, with topics, a way out, and one link home', () => {
  assert.ok(mail.html.includes('https://arxiv.org/abs/2612.28759'));
  assert.ok(mail.html.includes('Agents, Cost and speed'));
  assert.ok(mail.html.includes(UNSUBSCRIBE_SLOT) && mail.text.includes(UNSUBSCRIBE_SLOT));
  assert.ok(mail.html.includes('https://atlas.example/research'));
});
check('keyed to the day, dated, and free of em dashes', () => {
  assert.equal(mail.issueKey, '2026-12-18');
  assert.ok(mail.html.includes('Friday, December 18'));
  assert.ok(!(mail.html + mail.text + mail.subject).includes('\u2014'));
});
check('with a picture a caption explains the dots; without one nothing mentions them', () => {
  const image = { cid: 'preprint', filename: 'p.png', type: 'image/png', base64: 'AAAA' };
  const pictured = preprintMail(issue, 'https://atlas.example', { image, papers: 3421 });
  assert.ok(pictured.html.includes('Each dot is one of 3,421 papers') && pictured.html.includes('cid:preprint'));
  assert.deepEqual(pictured.images, [image]);
  assert.ok(!mail.html.includes('Each dot') && !mail.html.includes('cid:') && mail.images === undefined);
  assert.match(dotCaption(900, 1), /yellow one is below/);
  assert.match(dotCaption(900, 5), /five yellow ones are below/);
});
check('the strap counts papers and minutes', () => {
  assert.equal(issueStrap([good]), 'One AI paper in a minute');
  const long = { headline: 'w '.repeat(9), takeaway: 'w '.repeat(24), why: 'w '.repeat(24), but: 'w '.repeat(18) };
  assert.equal(issueStrap(Array(5).fill(long)), 'Five AI papers in two minutes');
  assert.equal(readMinutes([]), 1);
});

console.log('open questions:');
const on = (a, b, between = 0) => [...Array(a).fill('a'), ...Array(b).fill('b'), ...Array(between).fill('between')].map((side) => ({ side }));
check('a question needs five papers and two on each side', () => {
  assert.ok(isOpen(on(3, 2)) && isOpen(on(9, 2, 1)));
  assert.ok(!isOpen(on(2, 2)) && !isOpen(on(10, 1)) && !isOpen(on(1, 1, 9)) && !isOpen([]));
});
check('leanOf leans only at three to one', () => {
  assert.equal(leanOf(on(9, 3)), 'a');
  assert.equal(leanOf(on(2, 6)), 'b');
  assert.equal(leanOf(on(5, 2, 8)), 'split');
});
check('cleanQuestion tidies the wording and refuses labels that match or run on', () => {
  assert.deepEqual(cleanQuestion({ question: 'is one agent enough for real work', side_a: 'one agent.', side_b: 'a team' }),
    { question: 'Is one agent enough for real work?', side_a: 'One agent', side_b: 'A team' });
  assert.equal(cleanQuestion({ question: 'Is one agent enough for work?', side_a: 'Yes', side_b: 'yes.' }), null);
  assert.equal(cleanQuestion({ question: 'Why?', side_a: 'Yes', side_b: 'No' }), null);
  assert.equal(cleanQuestion({}), null);
});
check('cleanPlacements drops unknown papers, repeats and "none", and trims without losing the smaller side', () => {
  const ids = Array.from({ length: 30 }, (_, i) => `id${i}`);
  const why = 'It helps in tests';
  assert.deepEqual(cleanPlacements([{ i: 0, side: 'a', why }, { i: 0, side: 'b', why }, { i: 99, side: 'a', why }, { i: 1, side: 'none', why }, { i: 2, side: 'b', why: 'no' }], ids),
    [{ paper_id: 'id0', side: 'a', why: 'It helps in tests.' }]);
  const many = cleanPlacements(ids.map((_, i) => ({ i, side: i < 27 ? 'a' : 'b', why })), ids);
  assert.equal(many.length, MAX_PAPERS);
  assert.equal(many.filter((p) => p.side === 'b').length, 3);
  assert.deepEqual(cleanPlacements(undefined, ids), []);
});

console.log('the field:');
check('a trend needs a real change in share, not a busier arXiv', () => {
  assert.equal(trendOf(40, 200, 80, 400), 'steady');
  assert.equal(trendOf(80, 400, 80, 400), 'steady');
  assert.equal(trendOf(60, 200, 60, 400), 'up');
  assert.equal(trendOf(10, 200, 80, 400), 'down');
  assert.equal(trendOf(6, 200, 2, 400), 'steady');
  assert.equal(trendOf(0, 0, 0, 0), 'steady');
});
check('the title says what moved, and says so when nothing did', () => {
  const t = (label, trend, recent) => ({ label, trend, recent });
  assert.equal(fieldHeadline([t('Agents', 'up', 9), t('Voice', 'down', 2)]), 'Agents is picking up while voice cools');
  assert.equal(fieldHeadline([t('Agents', 'up', 9), t('Coding', 'up', 2)]), 'Agents and Coding are picking up');
  assert.equal(fieldHeadline([t('Voice', 'steady', 2), t('Agents', 'steady', 9)]), 'Agents draws the most strong work, and the mix is steady');
});
check('packCell gives every paper its own place inside the lane', () => {
  for (const n of [1, 4, 5, 6, 13, 25]) {
    const cells = packCell(n);
    assert.equal(cells.length, n);
    assert.equal(new Set(cells.map((c) => `${c.dx},${c.dy}`)).size, n);
    assert.ok(cells.every((c) => Math.abs(c.dy) <= 2.5));
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
