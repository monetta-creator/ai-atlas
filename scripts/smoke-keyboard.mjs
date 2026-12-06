// Shell behaviour smoke test against a running server (headless Chromium):
// skip link, palette open/close and focus return, the Signal Board's
// Space preview + Esc, active sidebar row after client navigation, Auto /
// stored appearance, theme init order, Reduce Motion (spinners keep
// turning), Increase Contrast (opaque toolbar). Read-only GETs.
//   node scripts/smoke-keyboard.mjs   (SMOKE_COOKIE="name=value" to sign in)
// Exit code 1 on any FAIL. Edge cases E6-E9, E17-E20 in the redesign log.
import { chromium } from 'playwright';
const COOKIE = process.env.SMOKE_COOKIE; const BASE = process.env.BASE ?? 'http://localhost:3100';
const b = await chromium.launch(); const out = [];
const ok = (k, v, note = '') => out.push(`${v ? 'pass' : 'FAIL'}  ${k} ${note}`);
async function ctxFor(opts = {}) { const c = await b.newContext({ viewport: { width: 1280, height: 860 }, ...opts }); if (COOKIE) { const [n, ...r] = COOKIE.split('='); await c.addCookies([{ name: n, value: r.join('='), url: BASE }]); } return c; }
// E17 skip link + palette + focus return
{ const c = await ctxFor(); const p = await c.newPage(); await p.goto(BASE + '/signals', { waitUntil: 'networkidle' });
  await p.keyboard.press('Tab'); ok('E17 first Tab = skip link', await p.evaluate(() => document.activeElement?.classList.contains('skip-link')));
  const sk = await p.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top >= 0 && r.bottom < 80; }); ok('E17 skip link visible on focus', sk);
  await p.keyboard.press('Enter'); ok('E17 Enter moves focus to #main', await p.evaluate(() => document.activeElement?.id === 'main'));
  await p.keyboard.press('Tab'); const before = await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 60));
  await p.keyboard.press('Meta+k'); await p.waitForTimeout(250);
  ok('E18 ⌘K opens palette', await p.evaluate(() => !!document.querySelector('.palette') && getComputedStyle(document.querySelector('.palette')).display !== 'none'));
  ok('E17 palette input focused', await p.evaluate(() => document.activeElement?.tagName === 'INPUT' && !!document.activeElement.closest('.palette')));
  await p.keyboard.type('map'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  ok('E17 Esc closes palette', await p.evaluate(() => !document.querySelector('.palette') || getComputedStyle(document.querySelector('.palette')).display === 'none'));
  const after = await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 60)); ok('E17 focus returns to opener', after === before, `(${(after||'').slice(0,40)})`);
  // focus ring visible
  const ring = await p.evaluate(() => { const a = document.querySelector('.sidebar a'); a.focus(); const s = getComputedStyle(a); return s.outlineStyle !== 'none' || s.boxShadow !== 'none'; }); ok('E17 focus-visible ring on sidebar row', ring);
  // E18 ⌘K while typing in a field
  await p.click('.sb-filters input, input[type="search"]').catch(() => {}); await p.keyboard.type('nv'); await p.keyboard.press('Meta+k'); await p.waitForTimeout(250);
  ok('E18 ⌘K from a field opens palette', await p.evaluate(() => !!document.querySelector('.palette')));
  await p.keyboard.press('Escape');
  // E20 inspector: select a row, Esc closes, focus back on the row
  await p.waitForTimeout(200); const row = p.locator('tr.sb-row').first(); await row.focus(); await p.keyboard.press(' '); await p.waitForTimeout(400);
  const open = await p.evaluate(() => document.querySelector('.inspector')?.hasAttribute('data-open')); ok('E20 Space on a row opens the inspector', !!open);
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  ok('E20 Esc closes the inspector', await p.evaluate(() => !document.querySelector('.inspector')?.hasAttribute('data-open')));
  ok('E17 focus back on the row', await p.evaluate(() => document.activeElement?.classList.contains('sb-row')), `(${await p.evaluate(() => document.activeElement?.tagName + '.' + document.activeElement?.className)})`);
  // E20 client navigation updates the active row
  await p.click('.sidebar a[href="/map"]'); await p.waitForURL('**/map'); await p.waitForTimeout(400);
  ok('E20 active sidebar row follows route', await p.evaluate(() => document.querySelector('.sidebar a[aria-current="page"]')?.getAttribute('href') === '/map'));
  await c.close(); }
// E6/E7 appearance
{ const c = await ctxFor({ colorScheme: 'dark' }); const p = await c.newPage(); await p.goto(BASE + '/signals', { waitUntil: 'networkidle' });
  const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor); ok('E6 auto follows dark', bg !== 'rgb(255, 255, 255)', bg);
  await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(100); const bg2 = await p.evaluate(() => getComputedStyle(document.body).backgroundColor); ok('E6 live switch to light without reload', bg2 !== bg, bg2);
  await p.evaluate(() => localStorage.setItem('atlas-console', JSON.stringify({ theme: 'dark' }))); await p.reload({ waitUntil: 'networkidle' });
  ok('E6 stored theme "dark" (old toggle) applies', await p.evaluate(() => document.documentElement.getAttribute('data-theme') === 'dark'));
  const headOrder = await p.evaluate(() => { const s = [...document.querySelectorAll('script')].find(x => x.textContent.includes('atlas-console')); const sb = document.querySelector('.sidebar'); const m = document.querySelector('#main'); return s && sb && m ? String(!!(s.compareDocumentPosition(sb) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(s.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING)) : 'missing'; });
  ok('E7 theme init precedes the chrome and content', headOrder === 'true', headOrder);
  await c.close(); }
// E9 reduce motion
{ const c = await ctxFor({ reducedMotion: 'reduce' }); const p = await c.newPage(); await p.goto(BASE + '/kit', { waitUntil: 'networkidle' });
  const r = await p.evaluate(() => { const sb = getComputedStyle(document.querySelector('.sidebar')).transitionDuration; const sp = document.querySelector('svg.spinner'); return { sb, spin: sp ? getComputedStyle(sp).animationIterationCount : 'none' }; });
  ok('E9 sidebar transition off', r.sb.split(',').every(d => parseFloat(d) < 0.01), r.sb); ok('E9 spinner still turns', r.spin === 'infinite', r.spin);
  await c.close(); }
// E8 increased contrast / reduced transparency (forced via media emulation where supported)
{ const c = await ctxFor({ contrast: 'more' }); const p = await c.newPage(); await p.goto(BASE + '/signals', { waitUntil: 'networkidle' });
  const r = await p.evaluate(() => getComputedStyle(document.querySelector('.toolbar')).backdropFilter); ok('E8 Increase Contrast: opaque toolbar', r === 'none', r); await c.close(); }
await b.close(); console.log(out.join('\n'));
process.exitCode = out.some((l) => l.startsWith('FAIL')) ? 1 : 0;
