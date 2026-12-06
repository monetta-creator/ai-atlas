// Live chat probe for the activity view (lib/ask/activity.ts): signs in with
// SMOKE_COOKIE (a member or admin session), sends ONE question to the local
// dev server, screenshots the activity block while it works and after it
// finishes, and prints the timeline. SPENDS ONE MODEL TURN (about a cent on
// Claude Haiku 5.5). WEB=1 turns Web Search on; DARK=1 for dark mode.
//   node scripts/probe-chat-activity.mjs "question" [out-prefix] [width]
import { chromium } from 'playwright';
const [question, out = 'private/redesign/shots/chat', width = '1280'] = process.argv.slice(2);
const w = Number(width);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: process.env.DARK ? 'dark' : 'light' });
const [n, ...r] = process.env.SMOKE_COOKIE.split('='); await ctx.addCookies([{ name: n, value: r.join('='), url: 'http://localhost:3100' }]);
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await p.goto('http://localhost:3100/', { waitUntil: 'load' }); await p.waitForTimeout(1500);
if (process.env.WEB) {
  const btn = w < 760 ? null : p.locator('button', { hasText: 'Web Search' }).first();
  if (btn) await btn.click(); else { await p.click('.ask-mob button[aria-label*="tools" i], .ask-mob button:has-text("+")').catch(() => {}); }
  await p.waitForTimeout(300);
}
await p.fill('textarea.ask-input', question);
await p.keyboard.press('Enter');
const t0 = Date.now(); let i = 0; const seen = new Set();
for (;;) {
  await p.waitForTimeout(700);
  const st = await p.evaluate(() => ({ live: !!document.querySelector('.ask-act[data-live]'), label: document.querySelector('.ask-act__label')?.textContent ?? '', peek: !!document.querySelector('.ask-act__peek'), found: document.querySelectorAll('.ask-act__found--live .ask-found').length, done: !!document.querySelector('details.ask-act') && !document.querySelector('.ask-act[data-live]') }));
  const key = st.label.slice(0, 40) + st.peek + st.found;
  if (st.live && !seen.has(key) && i < 8) { seen.add(key); i++; await p.screenshot({ path: `${out}-live-${i}.png` }); console.log(`live ${((Date.now() - t0) / 1000).toFixed(1)}s: ${st.label}${st.peek ? ' [thinking shown]' : ''}${st.found ? ` [${st.found} found]` : ''}`); }
  if (st.done || Date.now() - t0 > 120000) break;
}
await p.waitForTimeout(800);
const sum = await p.evaluate(() => document.querySelector('details.ask-act > summary')?.textContent ?? 'none');
console.log('summary:', sum);
await p.screenshot({ path: `${out}-done.png` });
await p.click('details.ask-act > summary').catch(() => {}); await p.waitForTimeout(300);
await p.screenshot({ path: `${out}-open.png`, fullPage: false });
const tl = await p.evaluate(() => [...document.querySelectorAll('details.ask-act .ask-act__step')].map((li) => `${li.getAttribute('data-kind')}: ${li.querySelector('.ask-act__text')?.textContent}${li.querySelector('.ask-act__thought') ? ' [+thought]' : ''}${li.querySelectorAll('.ask-found').length ? ` [${li.querySelectorAll('.ask-found').length} chips]` : ''}`));
console.log(tl.join('\n'));
console.log('errors:', errs.length ? errs.join(' | ') : 'none');
await b.close();
