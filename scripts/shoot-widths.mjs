// Responsive check: loads each route at each width (light and dark) in
// headless Chromium, saves a screenshot, and flags horizontal page overflow
// (document wider than the viewport), the commonest narrow-window bug.
//
//   node scripts/shoot-widths.mjs [out-dir] [route ...]
//   WIDTHS=390,960,1280 THEMES=light,dark SMOKE_COOKIE="name=value" BASE=http://localhost:3100
//
// Read-only: GETs pages, never submits a form. Screenshots go to out-dir
// (default private/redesign/shots/widths, untracked).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:3100';
const WIDTHS = (process.env.WIDTHS ?? '390,960,1280').split(',').map(Number);
const THEMES = (process.env.THEMES ?? 'light').split(',');
const [outArg, ...routeArgs] = process.argv.slice(2);
const OUT = outArg ?? 'private/redesign/shots/widths';
const ROUTES = routeArgs.length ? routeArgs : ['/', '/signals', '/map', '/blotter', '/savant', '/reports', '/datasets', '/tooling', '/about'];
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const problems = [];
for (const theme of THEMES) {
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({
      viewport: { width, height: width < 600 ? 844 : 900 },
      deviceScaleFactor: 1,
      colorScheme: theme === 'dark' ? 'dark' : 'light',
      isMobile: width < 600,
      hasTouch: width < 600,
    });
    if (process.env.SMOKE_COOKIE) {
      const [name, ...rest] = process.env.SMOKE_COOKIE.split('=');
      await ctx.addCookies([{ name, value: rest.join('='), url: BASE }]);
    }
    const page = await ctx.newPage();
    for (const route of ROUTES) {
      const slug = route === '/' ? 'home' : route.replace(/^\//, '').replace(/[/?=&]+/g, '_');
      try {
        const res = await page.goto(BASE + route, { waitUntil: 'networkidle', timeout: 45000 });
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => {
          const sw = document.documentElement.scrollWidth, iw = window.innerWidth;
          let widest = null;
          if (sw > iw + 1) {
            for (const el of document.querySelectorAll('body *')) {
              const r = el.getBoundingClientRect();
              if (r.right > iw + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed') {
                const inScroller = el.closest('.table-wrap, [style*="overflow"], pre, .ask-thread');
                if (!inScroller) { widest = `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 2).join('.')} right=${Math.round(r.right)}`; break; }
              }
            }
          }
          return { sw, iw, widest };
        });
        const file = `${OUT}/${slug}-${width}-${theme}.png`;
        await page.screenshot({ path: file, fullPage: false });
        const flag = m.sw > m.iw + 1 ? `OVERFLOW ${m.sw}>${m.iw} ${m.widest ?? ''}` : 'ok';
        if (flag !== 'ok' || (res && res.status() >= 500)) problems.push(`${route} @${width} ${theme}: ${flag} status=${res?.status()}`);
        console.log(`${flag.padEnd(8)} ${String(res?.status()).padEnd(4)} ${width} ${theme.padEnd(5)} ${route}`);
      } catch (e) {
        problems.push(`${route} @${width} ${theme}: ${e.message.split('\n')[0]}`);
        console.log(`ERROR    ${width} ${theme} ${route} ${e.message.split('\n')[0]}`);
      }
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`\n${problems.length} problem(s)`);
for (const p of problems) console.log('  ' + p);
process.exitCode = problems.length ? 1 : 0;
