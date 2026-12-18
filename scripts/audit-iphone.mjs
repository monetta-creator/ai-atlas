// iPhone web app audit (2026-12-06): the site as the installed Home Screen
// app sees it. Chromium emulating an iPhone 16 (393x852 CSS px, DPR 3, touch,
// mobile UA); WebKit-only behaviors (auto-zoom on focus, safe areas, the
// standalone shell) are checked by the rules iOS applies, not by WebKit.
//
//   node scripts/audit-iphone.mjs                 guest pages on BASE
//   BASE=http://localhost:3100 SMOKE_COOKIE="atlas_admin=..." PAGES=/savant/desk,/ node scripts/audit-iphone.mjs
//   STANDALONE=1  also emulates the installed app (display-mode: standalone + navigator.standalone)
//   SHOTS=1       saves a first-screen screenshot per page to private/redesign/shots/iphone/
//
// Per page: HTTP status, console errors, horizontal overflow (and the
// widest offender), form fields under 16px (iOS zooms the page on focus),
// tap targets under 44pt (Apple HIG) and under 24px (WCAG 2.5.8), links that
// strand an installed app (same-origin PDFs and downloads without a new
// tab; reported in STANDALONE mode, where the layout's handler covers them),
// and fixed or sticky bars at the bottom edge without a safe-area gap.
// Read-only: GETs pages, focuses nothing, submits nothing.
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = (process.env.BASE ?? 'https://ai-atlas-pi.vercel.app').replace(/\/$/, '');
const STANDALONE = process.env.STANDALONE === '1';
const SHOTS = process.env.SHOTS === '1';
const OUT = 'private/redesign/shots/iphone';
const DEFAULT_PAGES = ['/', '/login', '/signals', '/map', '/newsletters', '/blotter', '/savant', '/savant/archive', '/reports', '/datasets', '/research', '/tooling', '/scout', '/about', '/education', '/q/capability', '/concepts', '/traceroute'];
const PAGES = (process.env.PAGES ? process.env.PAGES.split(',') : DEFAULT_PAGES).map((p) => p.trim()).filter(Boolean);
if (SHOTS) mkdirSync(OUT, { recursive: true });

const device = devices['iPhone 16'];
const browser = await chromium.launch();
const context = await browser.newContext({ ...device });
if (process.env.SMOKE_COOKIE) {
  const [name, ...rest] = process.env.SMOKE_COOKIE.split('=');
  await context.addCookies([{ name, value: rest.join('='), url: BASE }]);
}
if (STANDALONE) await context.addInitScript(() => { Object.defineProperty(window.navigator, 'standalone', { get: () => true }); });

const rows = [];
for (const path of PAGES) {
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e.message).slice(0, 160)}`));
  if (STANDALONE) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] }).catch(() => {});
  }
  let status = 0;
  try {
    const res = await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 90_000 });
    status = res?.status() ?? 0;
  } catch (e) {
    rows.push({ path, status: 'timeout', note: String(e.message).slice(0, 120) });
    await page.close();
    continue;
  }
  await page.waitForTimeout(600);
  const m = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
    const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    // Overflow: the page, and the widest element past the right edge.
    let widest = null;
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed') {
        let p = el.parentElement; let clipped = false;
        while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') { clipped = true; break; } p = p.parentElement; }
        if (!clipped && (!widest || r.right > widest.right)) widest = { right: Math.round(r.right), tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 60) };
      }
    }
    const overflow = document.documentElement.scrollWidth - vw;
    // Fields under 16px zoom the page on focus in iOS Safari and the installed app.
    const fields = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=submit]):not([type=button]), textarea, select')]
      .filter(visible).map((el) => ({ el, fs: parseFloat(getComputedStyle(el).fontSize) }))
      .filter((x) => x.fs < 16).map((x) => `${x.el.tagName.toLowerCase()}[${label(x.el)}] ${x.fs}px`);
    // Tap targets.
    const targets = [...document.querySelectorAll('a[href], button, [role=button], [role=tab], [role=menuitem], summary, select, input[type=checkbox], input[type=radio], label[for]')]
      .filter(visible).map((el) => { const r = el.getBoundingClientRect(); return { el, w: r.width, h: r.height }; });
    const under44 = targets.filter((t) => t.w < 44 || t.h < 44);
    const under24 = targets.filter((t) => (t.w < 24 || t.h < 24) && t.el.closest('p, li, td, figcaption, blockquote') === null);
    // Links that strand an installed app: same-origin PDFs and downloads that replace the app's only page.
    const strand = [...document.querySelectorAll('a[href]')].filter((a) => {
      const u = new URL(a.href, location.href);
      const same = u.origin === location.origin;
      return same && (/\/pdf($|\?)|\.pdf($|\?)/.test(u.pathname + u.search) || a.hasAttribute('download') || /format=(csv|json|xlsx)/.test(u.search)) && a.target !== '_blank';
    }).map((a) => `${label(a)} -> ${new URL(a.href).pathname}`);
    // Fixed or sticky elements touching the bottom edge.
    const vh = window.innerHeight;
    const bottomBars = [...document.querySelectorAll('body *')].filter((el) => {
      const s = getComputedStyle(el); if (s.position !== 'fixed' && s.position !== 'sticky') return false;
      const r = el.getBoundingClientRect(); return visible(el) && r.bottom >= vh - 2 && r.height < vh * 0.6;
    }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} pb=${getComputedStyle(el).paddingBottom}`);
    const tiny = [...document.querySelectorAll('body *')].filter((el) => el.childElementCount === 0 && el.textContent.trim() && visible(el) && parseFloat(getComputedStyle(el).fontSize) < 11).length;
    return {
      overflow, widest, fields: fields.slice(0, 6), fieldCount: fields.length,
      targets: targets.length, under44: under44.length, under24: under24.length,
      under24eg: under24.slice(0, 5).map((t) => `${label(t.el)} ${Math.round(t.w)}x${Math.round(t.h)}`),
      strand: strand.slice(0, 6), strandCount: strand.length, bottomBars: bottomBars.slice(0, 4), tiny,
      metas: {
        viewport: document.querySelector('meta[name=viewport]')?.getAttribute('content') ?? null,
        capable: document.querySelector('meta[name="mobile-web-app-capable"], meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content') ?? null,
        status: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute('content') ?? null,
        themeColor: [...document.querySelectorAll('meta[name="theme-color"]')].map((x) => `${x.getAttribute('content')}${x.getAttribute('media') ? ` (${x.getAttribute('media')})` : ''}`),
        manifest: Boolean(document.querySelector('link[rel=manifest]')),
        touchIcon: Boolean(document.querySelector('link[rel="apple-touch-icon"]')),
        standalone: document.documentElement.hasAttribute('data-standalone'),
      },
    };
  });
  if (SHOTS) await page.screenshot({ path: `${OUT}/${(path === '/' ? 'home' : path.slice(1).replace(/\//g, '_'))}${STANDALONE ? '-app' : ''}.png` });
  rows.push({ path, status, errors: errors.slice(0, 3), ...m });
  await page.close();
}
await browser.close();

console.log(`iPhone audit · ${BASE} · ${STANDALONE ? 'installed app (standalone)' : 'Safari tab'} · ${device.viewport.width}x${device.viewport.height}`);
const metas = rows.find((r) => r.metas)?.metas;
if (metas) console.log('head:', JSON.stringify(metas));
for (const r of rows) {
  if (r.status === 'timeout') { console.log(`\n${r.path}  TIMEOUT ${r.note}`); continue; }
  console.log(`\n${r.path}  ${r.status}  overflow ${r.overflow}px${r.widest ? ` (widest ${r.widest.tag}.${r.widest.cls} to ${r.widest.right}px)` : ''}`);
  console.log(`  fields <16px: ${r.fieldCount}${r.fields.length ? ` · ${r.fields.join(' · ')}` : ''}`);
  console.log(`  tap targets: ${r.targets} · under 44pt: ${r.under44} · under 24px (outside prose): ${r.under24}${r.under24eg.length ? ` · e.g. ${r.under24eg.join(' · ')}` : ''}`);
  // In a Safari tab these links are fine (the browser has a back button); in
  // the installed app the layout's click handler opens them in a new sheet
  // (app/layout.tsx, set together with data-standalone).
  if (r.strandCount && STANDALONE && !r.metas.standalone) console.log(`  strands the installed app: ${r.strandCount} · ${r.strand.join(' · ')}`);
  else if (r.strandCount && STANDALONE) console.log(`  file links opened in a new sheet by the installed-app handler: ${r.strandCount}`);
  if (r.bottomBars.length) console.log(`  bottom bars: ${r.bottomBars.join(' · ')}`);
  if (r.tiny) console.log(`  text under 11px: ${r.tiny}`);
  if (r.errors.length) console.log(`  console errors: ${r.errors.join(' | ')}`);
}
