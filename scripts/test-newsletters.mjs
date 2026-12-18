// Pure tests for the newsletters: addresses, the sender line, setup state,
// the unsubscribe slot and headers, retry rules, the shared email layout and
// the Daily Edition's email. No DB, no network.
// Run: node scripts/test-newsletters.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  cleanName, emailSetup, fillUnsubscribe, fromFor, isCurrentIssue, isTransient, listHeaders, normalizeEmail, originFrom,
  plainError, testSubject, unsubscribePage, unsubscribePost,
} from '../lib/newsletters/core.ts';
import { NEWSLETTERS, NEWSLETTER_KEYS, UNSUBSCRIBE_SLOT, isNewsletterKey } from '../lib/newsletters/types.ts';
import { esc, footerBlock, longDay, renderMailHtml, renderMailText, safeHref } from '../lib/newsletters/layout.ts';
import { editionIssue, editionMail, firstSentence, sourceFor } from '../lib/edition/email-core.ts';
import { isChromeless } from '../lib/nav.ts';

let pass = 0; let fail = 0;
function check(name, fn) { try { fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); } }
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

console.log('newsletters:');

// ---- addresses ----
check('normalizeEmail trims and lower-cases', () => {
  assert.equal(normalizeEmail('  Ada.Lovelace+AI@Example.COM '), 'ada.lovelace+ai@example.com');
  assert.equal(normalizeEmail("o'brien@mail.example.co.uk"), "o'brien@mail.example.co.uk");
});
check('normalizeEmail refuses lists, headers, display names and half addresses', () => {
  for (const bad of ['', 'ada', 'ada@', '@example.com', 'ada@example', 'a@b.com, c@d.com', 'a@b.com;c@d.com', 'a@b.com\nBcc: x@y.com',
    'Ada <ada@example.com>', 'ada @example.com', 'ada@exa mple.com', 'ada@-example.com', 'ada@example..com', `${'a'.repeat(250)}@example.com`]) {
    assert.equal(normalizeEmail(bad), null, JSON.stringify(bad));
  }
});
check('cleanName collapses space, caps length, empties to null', () => {
  assert.equal(cleanName('  Ada \n Lovelace '), 'Ada Lovelace');
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName('x'.repeat(200)).length, 80);
});

// ---- setup and sender ----
check('emailSetup: the shared onboarding address is not a sending domain', () => {
  assert.deepEqual(emailSetup({}), { key: false, domain: false });
  assert.deepEqual(emailSetup({ RESEND_API_KEY: ' ' }), { key: false, domain: false });
  assert.deepEqual(emailSetup({ RESEND_API_KEY: 'k', AGENT_EMAIL_FROM: 'Atlas <onboarding@resend.dev>' }), { key: true, domain: false });
  assert.deepEqual(emailSetup({ RESEND_API_KEY: 'k', NEWSLETTER_FROM: 'news@mail.example.com' }), { key: true, domain: true });
});
check('fromFor: NEWSLETTER_FROM first, a bare address gets the newsletter name, a named one is kept', () => {
  assert.equal(fromFor('preprint', { NEWSLETTER_FROM: 'news@mail.example.com', AGENT_EMAIL_FROM: 'x@y.com' }), 'Preprint from The AI Atlas <news@mail.example.com>');
  assert.equal(fromFor('savant', { NEWSLETTER_FROM: 'Atlas <news@mail.example.com>' }), 'Atlas <news@mail.example.com>');
  assert.equal(fromFor('edition', { AGENT_EMAIL_FROM: 'Atlas Agent <a@example.com>' }), 'Atlas Agent <a@example.com>');
  assert.equal(fromFor('edition', {}), undefined);
});
check('originFrom drops trailing slashes and falls back', () => {
  assert.equal(originFrom({ APP_BASE_URL: 'https://atlas.example.com//' }), 'https://atlas.example.com');
  assert.match(originFrom({}), /^https:\/\/[^/]+$/);
});

// ---- unsubscribe ----
const TOKEN = 'A'.repeat(43);
check('every unsubscribe slot is filled, in both parts', () => {
  const m = fillUnsubscribe({ html: `<a href="${UNSUBSCRIBE_SLOT}">x</a>${UNSUBSCRIBE_SLOT}`, text: `go ${UNSUBSCRIBE_SLOT}` }, 'https://a.example/unsubscribe/t$&');
  assert.ok(!m.html.includes(UNSUBSCRIBE_SLOT) && !m.text.includes(UNSUBSCRIBE_SLOT));
  assert.equal(m.text, 'go https://a.example/unsubscribe/t$&', 'a $ pattern in the link is not interpreted');
});
check('the header posts to the API route, the body link opens the page', () => {
  assert.equal(unsubscribePage('https://a.example', TOKEN), `https://a.example/unsubscribe/${TOKEN}`);
  const h = listHeaders(unsubscribePost('https://a.example', TOKEN));
  assert.equal(h['List-Unsubscribe'], `<https://a.example/api/newsletters/unsubscribe?t=${TOKEN}>`);
  assert.equal(h['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
});
check('only the POST handler can unsubscribe; the page never reads or writes the list', () => {
  const route = read('app/api/newsletters/unsubscribe/route.ts');
  const get = route.slice(route.indexOf('export async function GET'), route.indexOf('export async function POST'));
  assert.ok(!get.includes('unsubscribeByToken'), 'GET must not change anything');
  assert.ok(route.slice(route.indexOf('export async function POST')).includes('unsubscribeByToken('));
  const page = read('app/unsubscribe/[token]/page.tsx');
  assert.ok(!/lib\/(data|mutations|db|actions)/.test(page), 'the page must not touch the database');
  assert.ok(page.includes('method="post"'));
});
check('the unsubscribe page renders without the site chrome', () => {
  assert.equal(isChromeless(`/unsubscribe/${TOKEN}`), true);
  assert.equal(isChromeless('/newsletters'), false);
});

// ---- retries and words ----
check('isTransient: busy, broken and unreachable are retried; a refusal is not', () => {
  for (const t of ['Resend 429: rate limit', 'Resend 503: x', 'This operation was aborted', 'fetch failed']) assert.equal(isTransient(t), true, t);
  for (const f of ['Resend 422: invalid to', 'Resend 403: domain not verified', null, '']) assert.equal(isTransient(f), false, String(f));
});
check('plainError speaks plainly and never echoes the provider', () => {
  for (const e of ['Resend 403: {"message":"You can only send testing emails to your own email address"}', 'Resend 429: daily quota', 'Resend 422: {"x":1}', 'fetch failed', '', null, 'Resend not configured']) {
    const p = plainError(e);
    assert.ok(p.length > 10 && !/resend|\{|\d{3}|—/i.test(p), `${e} -> ${p}`);
  }
  assert.match(plainError('Resend 403: You can only send testing emails to'), /domain is not verified/);
});
check('isCurrentIssue: this week yes, an old rebuild no', () => {
  const now = new Date('2026-12-18T21:00:00Z');
  assert.equal(isCurrentIssue('2026-12-18', now), true);
  assert.equal(isCurrentIssue('2026-12-11', now), false);
  assert.equal(isCurrentIssue('not a day', now), false);
});
check('testSubject marks a test', () => assert.equal(testSubject('Hi'), '[Test] Hi'));

// ---- layout ----
const ISSUE = {
  name: 'Preprint', dateline: 'Friday, December 18.',
  items: [{ headline: 'A <b> & "c"', bullets: [{ label: 'The takeaway', text: 'One <script>.' }, { label: 'Yes, but', text: '  ' }],
    links: [{ label: 'Paper', href: 'https://arxiv.org/abs/1?a=1&b=2' }, { label: 'Bad', href: 'javascript:alert(1)' }], tags: ['Agents', 'Vision'] }],
  more: { title: 'Also today', links: [{ label: 'More', href: 'https://example.com/x' }, { label: 'Internal', href: '/signals/1' }] },
  closing: { label: 'Open', href: 'https://a.example/blotter' },
};
check('layout: text is escaped, unsafe and relative links are dropped, empty bullets vanish', () => {
  const h = renderMailHtml(ISSUE);
  assert.ok(h.includes('A &lt;b&gt; &amp; &quot;c&quot;') && !h.includes('<script'));
  assert.ok(h.includes('href="https://arxiv.org/abs/1?a=1&amp;b=2"'));
  assert.ok(!h.includes('javascript:') && !h.includes('/signals/1') && !h.includes('Internal') && !h.includes('Yes, but'));
});
check('layout: survives Outlook (tables, inline styles, no <style>, no flex or grid, no remote image)', () => {
  const h = renderMailHtml(ISSUE);
  assert.ok(!/<style|<img|display:\s*(flex|grid)|<link|<script|var\(--/i.test(h));
  assert.ok(h.includes('width="600"') && h.includes('role="presentation"'));
});
check('layout: exactly one unsubscribe slot per part, and every href is absolute', () => {
  const h = renderMailHtml(ISSUE); const t = renderMailText(ISSUE);
  assert.equal(h.split(UNSUBSCRIBE_SLOT).length - 1, 1);
  assert.equal(t.split(UNSUBSCRIBE_SLOT).length - 1, 1);
  assert.equal(footerBlock().split(UNSUBSCRIBE_SLOT).length - 1, 1);
  for (const [, href] of h.matchAll(/href="([^"]*)"/g)) assert.ok(href === UNSUBSCRIBE_SLOT || href.startsWith('https://'), href);
});
check('layout: the text part carries the same content', () => {
  const t = renderMailText(ISSUE);
  for (const s of ['A <b> & "c"', '- The takeaway: One <script>.', 'Paper: https://arxiv.org/abs/1?a=1&b=2', 'Topics: Agents, Vision', '- More: https://example.com/x']) assert.ok(t.includes(s), s);
  assert.ok(!t.includes('javascript'));
});
check('safeHref, esc, longDay', () => {
  assert.equal(safeHref('http://x.com/a"b'), null);
  assert.equal(safeHref(null), null);
  assert.equal(esc(null), '');
  assert.equal(longDay('2026-12-18'), 'Friday, December 18');
});

// ---- the Daily Edition email ----
const cluster = (id, url) => ({ id, lead: { url, headline: 'h' }, items: [] });
const EDITION = {
  day: '2026-12-18',
  pack: {
    clusters: [cluster('c1', 'https://www.cnbc.com/video/1'), cluster('c2', 'https://news.example.org/2')],
    thingsHappen: [{ headline: 'Brief one', url: 'https://b.example/1' }, { headline: 'No link', url: '/signals/2' }],
  },
  narrative: { front: [
    { clusterId: 'c1', headline: 'Chips get funded — again', why: 'The U.S. plan moves from pledge to contract this year. A second sentence follows.', numbers: 'It is worth $8.5 billion.', goDeeperHref: 'https://www.cnbc.com/video/1', goDeeperLabel: 'x', coverage: '' },
    { clusterId: 'c2', headline: 'Second story', why: 'Short.', numbers: null, goDeeperHref: '/signals/abc', goDeeperLabel: 'x', coverage: '' },
  ] },
};
check('edition: an in-app go-deeper link is replaced by the outlet that reported it', () => {
  assert.deepEqual(sourceFor(EDITION.narrative.front[1], EDITION.pack), { label: 'news.example.org', href: 'https://news.example.org/2' });
  assert.deepEqual(sourceFor(EDITION.narrative.front[0], EDITION.pack), { label: 'cnbc.com', href: 'https://www.cnbc.com/video/1' });
  assert.equal(sourceFor({ clusterId: 'zz', goDeeperHref: '/x' }, EDITION.pack), null);
});
check('edition: one sentence of why, no em dash, no empty numbers line', () => {
  const i = editionIssue(EDITION, 'https://a.example');
  assert.equal(i.items[0].headline, 'Chips get funded, again');
  assert.equal(i.items[0].bullets[0].text, 'The U.S. plan moves from pledge to contract this year.');
  const m = editionMail(EDITION, 'https://a.example');
  assert.equal((m.html.match(/By the numbers/g) ?? []).length, 1);
  assert.ok(!`${m.html}${m.text}${m.subject}`.includes('—'));
  assert.equal(m.issueKey, '2026-12-18');
  assert.deepEqual(i.more.links.map((l) => l.label), ['Brief one']);
});
check('edition: nothing on the front means no email', () => {
  assert.equal(editionMail({ ...EDITION, narrative: { front: [] } }, 'https://a.example'), null);
});
check('firstSentence keeps abbreviations, decimals and short openers whole', () => {
  assert.equal(firstSentence('It cost $3.2 billion in the first year alone. Next.'), 'It cost $3.2 billion in the first year alone.');
  assert.equal(firstSentence('No. It did not change anything for the buyers. Next.'), 'No. It did not change anything for the buyers.');
  assert.equal(firstSentence('One sentence only'), 'One sentence only');
});

// ---- registry and copy ----
check('the keys match the migration and each has a name, a cadence and a blurb', () => {
  assert.ok(read('supabase/migrations/0090_preprint_newsletters.sql').includes(`(${NEWSLETTER_KEYS.map((k) => `'${k}'`).join(', ')})`));
  for (const k of NEWSLETTER_KEYS) assert.ok(NEWSLETTERS[k].name && NEWSLETTERS[k].cadence && NEWSLETTERS[k].blurb);
  assert.equal(isNewsletterKey('preprint'), true);
  assert.equal(isNewsletterKey('toString'), false);
});
check('no em dash in anything a person reads', () => {
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1').replace(/replace\(\/[^\n]*/g, '');
  for (const f of ['components/newsletters/NewslettersPanel.tsx', 'app/newsletters/page.tsx', 'app/unsubscribe/[token]/page.tsx', 'lib/actions/newsletters.ts', 'lib/newsletters/core.ts', 'lib/newsletters/layout.ts', 'lib/edition/email-core.ts']) {
    assert.ok(!strip(read(f)).includes('—'), f);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
