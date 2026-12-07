// Visual and interaction test for the Savant 2 web story
// (components/savant/story/*), run against the dev-only preview route.
//
//   node scripts/shoot-savant.mjs [week]        week = fixture (default) or YYYY-MM-DD
//   SMOKE_COOKIE="atlas_admin=..." BASE=http://localhost:3100 WIDTHS=1280,390 THEMES=light,dark
//
// For each width and appearance: loads /savant/preview/<week>, fails on a
// non-200, console errors or horizontal page overflow, saves a full-page
// screenshot plus one per exhibit, then drives the interactive pieces:
// a chart hover shows the tooltip, a footnote opens the source panel, the
// timeline scrubs (wide) or lists (phone), an analysis cell lights its row
// and column, a legend toggle hides a line, a network node lights its links,
// a quadrant point shows its card, an evidence filter narrows the board.
// Read-only: GETs one page, never submits a form. Screenshots go to
// private/redesign/shots/savant2/ (untracked).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:3100';
const WEEK = process.argv[2] ?? 'fixture';
const WIDTHS = (process.env.WIDTHS ?? '1280,390').split(',').map(Number);
const THEMES = (process.env.THEMES ?? 'light,dark').split(',');
const OUT = process.env.OUT ?? 'private/redesign/shots/savant2';
mkdirSync(OUT, { recursive: true });

const problems = [];
const passes = [];
const check = (label, ok, detail = '') => {
  (ok ? passes : problems).push(`${label}${detail ? ` (${detail})` : ''}`);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` · ${detail}` : ''}`);
};

// Element shots hide the window chrome that would otherwise sit over a tall
// exhibit (the sticky toolbar, the progress bar, the dev badge).
const SHOT_STYLE = '.toolbar, .sv2-progress, .skip-link, nextjs-portal { visibility: hidden !important; }';

const browser = await chromium.launch();
for (const theme of THEMES) {
  for (const width of WIDTHS) {
    const tag = `${width} ${theme}`;
    const phone = width < 600;
    const ctx = await browser.newContext({
      viewport: { width, height: phone ? 844 : 900 },
      deviceScaleFactor: phone ? 2 : 1,
      colorScheme: theme === 'dark' ? 'dark' : 'light',
      isMobile: phone,
      hasTouch: phone,
    });
    if (process.env.SMOKE_COOKIE) {
      const [name, ...rest] = process.env.SMOKE_COOKIE.split('=');
      await ctx.addCookies([{ name, value: rest.join('='), url: BASE }]);
    }
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));

    // Not networkidle: the app chrome keeps a poller open, so idle never comes.
    const res = await page.goto(`${BASE}/savant/preview/${WEEK}`, { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.sv2', { timeout: 30000 }).catch(() => {});
    // Hydrated: React has attached its props to the first footnote button.
    await page.waitForFunction(() => {
      const el = document.querySelector('.sv2-cite');
      return !el || Object.keys(el).some((k) => k.startsWith('__reactProps'));
    }, null, { timeout: 30000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    check(`${tag} status`, res?.status() === 200, `HTTP ${res?.status()}`);
    const hasStory = await page.locator('.sv2').count();
    check(`${tag} story renders`, hasStory === 1);
    if (!hasStory) { await page.screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-broken.png`, fullPage: true }); await ctx.close(); continue; }

    // Scroll through once so every exhibit mounts and measures, then back up.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(400);

    const overflow = await page.evaluate(() => {
      const iw = window.innerWidth;
      const sw = document.documentElement.scrollWidth;
      if (sw <= iw + 1) return null;
      for (const el of document.querySelectorAll('.sv2 *')) {
        const r = el.getBoundingClientRect();
        if (r.right > iw + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed' && !el.closest('.sv2-ach__scroll, .sv2-table')) {
          return `${sw}>${iw} at ${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').split(' ')[0]} right=${Math.round(r.right)}`;
        }
      }
      return `${sw}>${iw}`;
    });
    check(`${tag} no page overflow`, !overflow, overflow ?? '');

    await page.screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-full.png`, fullPage: true });
    await page.screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-top.png` });
    const exhibits = page.locator('.sv2-ex');
    const n = await exhibits.count();
    for (let i = 0; i < n; i++) {
      const ex = exhibits.nth(i);
      const kind = await ex.getAttribute('data-kind');
      await ex.scrollIntoViewIfNeeded();
      await ex.screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-x${i + 1}-${kind}.png`, style: SHOT_STYLE });
    }

    // Rail: shown on wide windows only.
    const railShown = await page.locator('.sv2-rail').isVisible();
    if (!phone) check(`${tag} section rail visible`, railShown);
    else check(`${tag} section rail hidden on phone`, !railShown);

    // 1. Series: hover (or tap) the plot shows the tooltip.
    const hit = page.locator('.sv2-series .sv2-hit').first();
    if (await hit.count()) {
      await hit.scrollIntoViewIfNeeded();
      const box = await hit.boundingBox();
      if (box) await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
      await page.waitForTimeout(120);
      const tip = await page.locator('.sv2-series .sv2-tip').textContent().catch(() => null);
      check(`${tag} chart tooltip on hover`, !!tip && tip.length > 4, tip?.slice(0, 60) ?? 'none');
      await page.locator('.sv2-series').screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-i-series-hover.png`, style: SHOT_STYLE });
      const lines = await page.locator('.sv2-series .sv2-line').count();
      await page.locator('.sv2-series .sv2-legend__item').first().click();
      await page.waitForTimeout(80);
      const after = await page.locator('.sv2-series .sv2-line').count();
      check(`${tag} legend toggle hides a line`, after === lines - 1, `${lines} -> ${after}`);
      await page.locator('.sv2-series .sv2-legend__item').first().click();
    }

    // 2. A footnote in the prose opens the source panel.
    const cite = page.locator('.sv2-story .sv2-p .sv2-cite').first();
    if (await cite.count()) {
      await cite.scrollIntoViewIfNeeded();
      const topBefore = (await cite.boundingBox())?.y ?? 0;
      for (let k = 0; k < 3 && !(await page.locator('.inspector[data-open]').count()); k++) {
        await cite.click();
        await page.waitForTimeout(600);
      }
      const open = await page.locator('.inspector[data-open]').count();
      const topAfter = (await cite.boundingBox())?.y ?? 0;
      check(`${tag} footnote holds its place when the panel opens`, Math.abs(topAfter - topBefore) < 40, `moved ${Math.round(topAfter - topBefore)}px`);
      const grade = await page.locator('.inspector[data-open] .sv2-src__gradeword').textContent().catch(() => null);
      check(`${tag} footnote opens source panel`, open === 1 && !!grade, grade ?? 'no panel');
      await page.screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-i-source-panel.png` });
      if (open) await page.locator('.inspector[data-open] [aria-label="Close inspector"]').click();
      await page.waitForTimeout(350);
    }

    // 3. Timeline: scrub on wide windows; a vertical list on phones.
    const tl = page.locator('.sv2-tl').first();
    if (await tl.count()) {
      await tl.scrollIntoViewIfNeeded();
      if (!phone) {
        const when = () => page.locator('.sv2-tl__when').first().textContent();
        const before = await when();
        await page.locator('.sv2-tl__stop').first().focus();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(120);
        const afterKeys = await when();
        check(`${tag} timeline arrow keys move the selection`, before !== afterKeys, `${before} -> ${afterKeys}`);
        const box = await page.locator('.sv2-tl__track').first().boundingBox();
        if (box) {
          await page.mouse.move(box.x + 4, box.y + 20);
          await page.mouse.down();
          await page.mouse.move(box.x + box.width * 0.5, box.y + 20, { steps: 6 });
          await page.mouse.move(box.x + box.width - 2, box.y + 20, { steps: 6 });
          await page.mouse.up();
        }
        await page.waitForTimeout(120);
        const afterDrag = await when();
        const total = await page.locator('.sv2-tl__stop').count();
        check(`${tag} timeline drag scrubs to the end`, (afterDrag ?? '').includes(`${total} of ${total}`), afterDrag ?? '');
        await page.mouse.move(2, 2);
        await tl.screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-i-timeline.png`, style: SHOT_STYLE });
      } else {
        const listShown = await page.locator('.sv2-tl__list').first().isVisible();
        check(`${tag} timeline list on phone`, listShown);
      }
    }

    // 4. ACH: hovering a cell lights its row and column.
    const cell = page.locator('.sv2-ach tbody td[data-fit]').nth(4);
    if (await cell.count()) {
      await cell.scrollIntoViewIfNeeded();
      if (phone) await cell.focus(); else await cell.hover();
      await page.waitForTimeout(100);
      const hot = await page.locator('.sv2-ach tbody td[data-hot]').count();
      const head = await page.locator('.sv2-ach thead th[data-hot]').count();
      const rows = await page.locator('.sv2-ach tbody tr').count();
      const cols = await page.locator('.sv2-ach thead th').count() - 1;
      check(`${tag} ACH highlights row and column`, hot === rows + cols - 1 && head === 1, `${hot} cells lit`);
      await page.locator('.sv2-ach').screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-i-ach.png`, style: SHOT_STYLE });
      await page.mouse.move(2, 2);
    }

    // 5. Network: hovering a node lights its links (wide); phones get a list.
    const node = page.locator('.sv2-net__node').first();
    if (await node.count()) {
      await node.scrollIntoViewIfNeeded();
      await node.hover();
      await page.waitForTimeout(100);
      const lit = await page.locator('.sv2-net__edge[data-on]').count();
      check(`${tag} network hover lights links`, lit > 0, `${lit} links`);
      await page.locator('.sv2-net').screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-i-network.png`, style: SHOT_STYLE });
      await page.mouse.move(2, 2);
    } else if (await page.locator('.sv2-net--list').count()) {
      check(`${tag} network list on phone`, await page.locator('.sv2-net__item').count() > 0);
    }

    // 6. Quadrant: a point shows its card.
    const pt = page.locator('.sv2-quad__pt').nth(1);
    if (await pt.count()) {
      await pt.scrollIntoViewIfNeeded();
      if (phone) await pt.focus(); else await pt.hover();
      await page.waitForTimeout(100);
      const card = await page.locator('.sv2-quad__tip').count();
      check(`${tag} quadrant point shows its card`, card === 1);
      await page.locator('.sv2-quad').screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-i-quadrant.png`, style: SHOT_STYLE });
      await page.mouse.move(2, 2);
    }

    // 7. Evidence board: a type filter narrows the cards.
    const board = page.locator('.sv2-board').first();
    if (await board.count()) {
      await board.scrollIntoViewIfNeeded();
      const all = await page.locator('.sv2-board__card').count();
      await page.locator('.sv2-board__filters .chip').nth(1).click();
      await page.waitForTimeout(80);
      const some = await page.locator('.sv2-board__card').count();
      check(`${tag} evidence filter narrows the board`, some > 0 && some < all, `${all} -> ${some}`);
      await page.locator('.sv2-board__filters .chip').first().click();
      await page.locator('.sv2-board__card').first().click();
      await page.waitForTimeout(400);
      const boardOpen = await page.locator('.inspector[data-open]').count() === 1;
      check(`${tag} evidence card opens source panel`, boardOpen);
      if (boardOpen) await page.locator('.inspector[data-open] [aria-label="Close inspector"]').click();
      await page.waitForTimeout(300);
    }

    // The bottom of the issue (hypotheses, method, sources), for review.
    await page.locator('#hypotheses').scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-hypotheses.png` });
    await page.locator('#sources').scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: `${OUT}/${WEEK}-${width}-${theme}-sources.png` });

    const real = errors.filter((e) => !/Download the React DevTools|\[HMR\]|\[Fast Refresh\]/.test(e));
    check(`${tag} no console errors`, real.length === 0, real.slice(0, 3).join(' | '));
    await ctx.close();
  }
}
await browser.close();

console.log(`\n${passes.length} passed, ${problems.length} failed · screenshots in ${OUT}/`);
if (problems.length) { for (const p of problems) console.log(`  FAIL ${p}`); process.exit(1); }
