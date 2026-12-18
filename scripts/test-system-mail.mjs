// Pure tests for the plain emails Halftone sends about itself
// (lib/email/system.ts and its callers). Sends nothing.
// Run: node scripts/test-system-mail.mjs
import assert from 'node:assert/strict';
import { button, esc, fact, systemMail } from '../lib/email/system.ts';
import { renderAccessRequestHtml, renderKeyIssuedHtml } from '../lib/portal/email.ts';
import { renderBriefHtml } from '../lib/agent/email.ts';

let pass = 0; let fail = 0;
function check(name, fn) { try { fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); } }

const request = renderAccessRequestHtml({ name: '<b>Ada</b>', email: 'ada@example.invalid', reason: 'I "read" <script>x</script>', userAgent: null, consoleUrl: 'https://a.example/access?x=1&y=2' });
const issued = renderKeyIssuedHtml({ name: 'Ada', link: 'https://a.example/k?key=abc&z=1', expiresAt: '2027-03-01T00:00:00Z', host: 'https://a.example/' });
const brief = renderBriefHtml('2026-12-18', { headline: 'One & done', sections: [{ title: 'Today', body: 'Fine <i>' }], proposals: [{ text: 'Tap me' }], willDo: [] }, [{ severity: 'high', title: 'A <job> failed', href: '/ops', last_seen: new Date().toISOString() }]);

check('what a stranger typed is escaped, in text and in links', () => {
  assert.ok(request.includes('&lt;b&gt;Ada&lt;/b&gt; asked for an access key'));
  assert.ok(!request.includes('<script>') && request.includes('&lt;script&gt;'));
  assert.ok(request.includes('href="https://a.example/access?x=1&amp;y=2"'));
  assert.ok(brief.includes('A &lt;job&gt; failed') && brief.includes('Fine &lt;i&gt;'));
});
check('the key email carries the link twice (button and plain), the host and a readable date', () => {
  assert.equal(issued.match(/href="https:\/\/a\.example\/k\?key=abc&amp;z=1"/g).length, 2);
  assert.ok(issued.includes('March 1, 2027'));
  assert.ok(issued.includes('signs you in on a.example.'));
});
check('missing facts say so', () => { assert.ok(request.includes('Unknown')); assert.ok(renderAccessRequestHtml({ name: 'A', email: 'a@example.invalid', reason: ' ', userAgent: 'x', consoleUrl: 'https://a.example' }).includes('None given')); });
check('the Agent brief: findings by severity word, proposals, no empty section', () => {
  assert.ok(brief.includes('Urgent.') && brief.includes('Needs your tap') && brief.includes('Dec 18, 2026'));
  assert.ok(!brief.includes('On its own'));
  assert.ok(renderBriefHtml('2026-12-18', { headline: 'x' }, []).includes('Nothing open.'));
});
check('the look: one blue band, no capitals by style, no rounded corners, no em dash, no old name', () => {
  for (const html of [request, issued, brief]) {
    assert.ok(html.includes('background:#0b4fd6'));
    assert.doesNotMatch(html, /text-transform|letter-spacing:\s*0\.0[1-9]|border-radius|—|The AI Atlas|>Atlas/);
    assert.doesNotMatch(html, /undefined|null|NaN/);
  }
});
check('the helpers: a button is a table cell, a colour can be swapped, a label is escaped', () => {
  assert.match(button('https://a.example', 'Go', '#b3123f'), /bgcolor="#b3123f"/);
  assert.ok(fact('<x>', 'y').includes('&lt;x&gt;'));
  assert.equal(esc('"'), '&quot;');
  assert.ok(systemMail({ title: 't', body: '', footer: 'f', name: 'Savant' }).includes('>Savant</td>'));
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
