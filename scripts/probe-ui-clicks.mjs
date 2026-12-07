// Click-through UI pass (2026-12-06), local only: loads every page route in
// headless Chromium and clicks every SAFE control on it (disclosures, tabs,
// segmented controls, menus, inspector rows, filter chips, the palette), then
// reports page crashes, console errors, horizontal page overflow and popovers
// or menus drawn outside the viewport. Never clicks a form submit, a link that
// leaves the page, or a control whose label reads as an action with effects
// (publish, delete, archive, run, save, send, generate, approve, ...).
//
//   node scripts/probe-ui-clicks.mjs [base=http://localhost:3100] [route ...]
//   SMOKE_COOKIE="name=value" to load as a signed-in viewer; WIDTH=390 for phone;
//   SHOTS=dir to save a screenshot of every page after its clicks.
//   STRICT=1 (use it for an admin session; the dev server writes to the real
//   database): only disclosures, tabs, menus, info popovers and inspector rows,
//   and nothing inside a form. Chips and toggles can save on click.
import { chromium } from 'playwright';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const [baseArg, ...only] = process.argv.slice(2);
const BASE = baseArg ?? 'http://localhost:3100';
const WIDTH = Number(process.env.WIDTH ?? 1280);
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

function pages(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'api' && !name.startsWith('_')) out.push(...pages(p)); }
    else if (name === 'page.tsx') out.push(p);
  }
  return out;
}
const appDir = new URL('../app/', import.meta.url).pathname;
const DETAIL = ['/claim/3.3', '/bridge/B1', '/q/unit-economics', '/datasets/signals', '/concepts/alignment', '/tooling/table'];
const routes = new Set(DETAIL);
for (const file of pages(appDir)) {
  const rel = '/' + relative(appDir, file).replace(/\/?page\.tsx$/, '');
  if (rel.includes('[')) continue;
  routes.add(rel === '/' ? '/' : rel.replace(/\/$/, ''));
}
const list = only.length ? only : [...routes].sort();

// Labels that mean an action with effects: never clicked.
const UNSAFE = /resolve|dismiss|accept|keep|drop|skip|pin|track|mute|mark|merge|tag|assign|retire|restore|clear|confirm|pause|resume|kill|publish|unpublish|delete|remove|archive|unarchive|run|save|send|generate|approve|reject|submit|create|add |import|reset|revoke|disable|enable|sign out|log ?out|regenerate|retry|start|stop|cancel|apply|draft|diagnose|suggest|summarize|enhance|scan|refresh|rebuild|upload|request|unlock|continue as guest|lock|promote|veto|backfill|capture|snapshot|email|download|copy|share/i;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH < 600 ? 844 : 900 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600 });
if (process.env.SMOKE_COOKIE) {
  const [n, ...r] = process.env.SMOKE_COOKIE.split('=');
  await ctx.addCookies([{ name: n, value: r.join('='), url: BASE }]);
}
const report = [];
let clicksTotal = 0;
for (const route of list) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message.slice(0, 160)}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource.*(404|401|403)|_vercel\/insights|favicon|Download the React DevTools/i.test(t)) return;
    errs.push(`console: ${t.slice(0, 160)}`);
  });
  const issues = [];
  let clicks = 0;
  try {
    await page.goto(BASE + route, { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(600);
    const url0 = page.url();
    // Candidates, tagged in the page so each can be clicked by index.
    const n = await page.evaluate(([unsafeSrc, strict]) => {
      const UNSAFE = new RegExp(unsafeSrc, 'i');
      const sel = (strict
        ? ['details > summary', '[role="tab"]', 'button[aria-haspopup]', 'tr.sb-row', 'button.pagetop-info, .pagetop-info']
        : ['details > summary', '[role="tab"]', '.segmented button', 'button[aria-haspopup]', 'button[aria-expanded]',
          'button.chip', 'button.ask-chip', '.sb-filters button', 'tr.sb-row', 'button.pagetop-info, .pagetop-info']).join(',');
      const els = [...document.querySelectorAll(sel)].filter((el) => {
        if (el.closest('.sidebar, .toolbar')) return false; // the shell is covered by smoke-keyboard
        if (strict && el.closest('form') && el.tagName !== 'SUMMARY') return false;
        if (el.closest('form') && (el.getAttribute('type') === 'submit' || el.tagName === 'BUTTON' && !el.getAttribute('type'))) return false;
        const label = (el.getAttribute('aria-label') || el.textContent || '').trim();
        if (UNSAFE.test(label)) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).slice(0, 30);
      els.forEach((el, i) => el.setAttribute('data-probe', String(i)));
      return els.length;
    }, [UNSAFE.source, !!process.env.STRICT]);
    for (let i = 0; i < n; i++) {
      const loc = page.locator(`[data-probe="${i}"]`);
      if (!(await loc.count())) continue;
      const desc = await loc.evaluate((el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}"`);
      try {
        if ((await loc.evaluate((el) => el.tagName)) === 'TR') { await loc.focus(); await page.keyboard.press(' '); }
        else await loc.click({ timeout: 2500 });
        clicks++;
        await page.waitForTimeout(250);
        if (page.url() !== url0) { await page.goBack({ waitUntil: 'load' }).catch(() => {}); await page.waitForTimeout(400); continue; }
        const geo = await page.evaluate(() => {
          const out = [];
          if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(`page overflow ${document.documentElement.scrollWidth}>${window.innerWidth}`);
          for (const el of document.querySelectorAll('.menu, .popover, [role="menu"], [role="dialog"], .inspector[data-open]')) {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0) continue;
            if (r.right > window.innerWidth + 1 || r.left < -1 || r.bottom > window.innerHeight + 1) out.push(`${el.className.split(' ')[0] || el.getAttribute('role')} outside viewport (${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)})`);
          }
          return out;
        });
        for (const g of geo) issues.push(`after ${desc}: ${g}`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(120);
      } catch (e) {
        issues.push(`click failed ${desc}: ${e.message.split('\n')[0].slice(0, 100)}`);
      }
    }
    // The palette opens and closes on every page.
    await page.keyboard.press('Meta+k');
    await page.waitForTimeout(250);
    const pal = await page.evaluate(() => !!document.querySelector('.palette'));
    if (!pal && !/^\/(login|showcase|costs\/deck|ingestion\/deck|research\/digest|signals\/digest|intel\/deck)/.test(route)) issues.push('palette did not open');
    await page.keyboard.press('Escape');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${route === '/' ? 'home' : route.slice(1).replace(/\//g, '_')}.png` });
  } catch (e) {
    issues.push(`load failed: ${e.message.split('\n')[0].slice(0, 120)}`);
  }
  clicksTotal += clicks;
  const all = [...new Set([...errs, ...issues])];
  report.push({ route, clicks, all });
  console.log(`${all.length ? 'ISSUE' : 'ok   '} ${String(clicks).padStart(2)} clicks  ${route}${all.length ? '\n        ' + all.join('\n        ') : ''}`);
  await page.close();
}
await browser.close();
const bad = report.filter((r) => r.all.length);
console.log(`\n${report.length} pages, ${clicksTotal} clicks, ${bad.length} with issues`);
process.exitCode = bad.length ? 1 : 0;
