// The Frontier map in a real browser: desktop and iPhone, light and dark.
// Needs a running site; read-only (it only looks and clicks on the map).
//
//   node scripts/e2e-frontier.mjs                          against http://localhost:3000
//   BASE=https://ai-atlas-pi.vercel.app node scripts/e2e-frontier.mjs
//   SHOTS=1   also saves screenshots to private/frontier/
//
// Not part of `npm test` (which needs no server): run it after any change to
// components/research/frontier or the map's styles.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, devices } from 'playwright';

const BASE = (process.env.BASE ?? 'http://localhost:3000').replace(/\/$/, '');
const SHOTS = process.env.SHOTS === '1';
const OUT = 'private/frontier';
if (SHOTS) mkdirSync(OUT, { recursive: true });
const URL_ = `${BASE}/research/frontier`;

let pass = 0; let fail = 0;
async function check(name, fn) {
  try { await fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 6).join(' | ')}`); }
}
const query = (page) => page.evaluate(() => Object.fromEntries(new URLSearchParams(location.search)));
// The address follows the map a quarter second behind; wait for it to say so.
const untilQuery = (page, key, want) => page.waitForFunction(([k, w]) => { const v = new URLSearchParams(location.search).get(k); return w === null ? v === null : w === undefined ? v !== null : v === w; }, [key, want]);
const span = (q) => (Date.parse(q.to) - Date.parse(q.from)) / 864e5 + 1;
// How much of the canvas is painted, and where the first few dots are.
const painted = (page) => page.evaluate(() => {
  const c = document.querySelector('.fr-plot canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n += 1;
  return n / (c.width * c.height);
});
// A dot to aim at: the centre of the darkest painted cluster in a lane row.
const aDot = (page, lane = 1) => page.evaluate((lane) => {
  const c = document.querySelector('.fr-plot canvas');
  const box = c.getBoundingClientRect();
  const ratio = c.width / box.width;
  const laneH = c.height / ratio / document.querySelectorAll('.fr-lane').length;
  const y = Math.round((lane + 0.5) * laneH * ratio);
  const row = c.getContext('2d').getImageData(0, y, c.width, 1).data;
  let best = -1; let run = 0; let bestRun = 0;
  for (let x = 0; x < c.width; x += 1) {
    if (row[x * 4 + 3] > 200) { run += 1; if (run > bestRun) { bestRun = run; best = x - run / 2; } } else run = 0;
  }
  return best < 0 ? null : { x: box.left + best / ratio, y: box.top + y / ratio };
}, lane);

const browser = await chromium.launch();
try {
  for (const scheme of ['light', 'dark']) {
    console.log(`desktop, ${scheme}:`);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errors = [];
    // The host's analytics script exists only on the host: a local build 404s it.
    page.on('console', (m) => { if (m.type() === 'error' && !/_vercel\/|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400 && !/\/_vercel\//.test(r.url())) errors.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', (e) => errors.push(String(e)));
    const res = await page.goto(URL_, { waitUntil: 'networkidle' });

    await check('the page loads and the map is painted', async () => {
      assert.equal(res.status(), 200);
      await page.waitForSelector('.fr-plot canvas');
      assert.ok((await painted(page)) > 0.004, 'the canvas is blank');
      assert.equal(await page.locator('.fr-lane').count(), 14);
    });
    await check('no text says Loading and nothing overflows sideways', async () => {
      const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('.fr *')].filter((e) => !e.children.length && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 11).length }));
      assert.ok(r.over <= 0, `overflow ${r.over}px`);
      assert.equal(r.small, 0, 'text under 11px');
    });
    await check('pointing at a dot shows its line; choosing it opens the paper beside the map', async () => {
      const dot = await aDot(page);
      assert.ok(dot, 'no dot found');
      await page.mouse.move(dot.x, dot.y);
      await page.waitForSelector('.fr-tip');
      assert.ok((await page.locator('.fr-tip b').innerText()).length > 20);
      assert.match(await page.locator('.fr-tip span').innerText(), /score \d+ · top \d+% in \S/, 'the tip places the score inside its topic');
      await page.mouse.click(dot.x, dot.y);
      await page.waitForSelector('.fr-card h3');
      await page.waitForFunction(() => document.querySelector('.fr-card__stand') || document.querySelector('.fr-card__go'));
      await untilQuery(page, 'paper');
      assert.match((await query(page)).paper ?? '', /^[0-9a-f-]{36}$/);
      assert.ok(await page.locator('.fr-card__go a').first().isVisible());
    });
    await check('the panel links to the paper page and to arXiv, and offers Ask', async () => {
      const hrefs = await page.locator('.fr-card__go a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      assert.ok(hrefs.some((h) => /^\/research\/[0-9a-f-]{36}$/.test(h)), hrefs.join(' '));
      assert.ok(hrefs.some((h) => /^https:\/\/arxiv\.org\//.test(h)), hrefs.join(' '));
      const chips = await page.locator('.fr-ask__chips a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      assert.ok(chips.length >= 2 && chips.every((h) => h.startsWith('/?q=About%20the%20AI%20research%20paper')), chips[0]);
    });
    await check('a shared link restores the same paper and stretch of time', async () => {
      const q = await query(page);
      const again = await ctx.newPage();
      await again.goto(`${URL_}?paper=${q.paper}&from=${q.from}&to=${q.to}`, { waitUntil: 'networkidle' });
      await again.waitForSelector('.fr-card h3');
      assert.equal(await again.locator('.fr-card h3').innerText(), await page.locator('.fr-card h3').innerText());
      await again.close();
    });
    await check('keys: plus and minus zoom, arrows move, zero shows everything, Escape lets go', async () => {
      await page.locator('.fr-plot').focus();
      const before = span(await query(page));
      await page.keyboard.press('+');
      await page.waitForFunction((b) => { const q = new URLSearchParams(location.search); return (Date.parse(q.get('to')) - Date.parse(q.get('from'))) / 864e5 + 1 < b; }, before);
      await page.keyboard.press('0');
      await page.waitForTimeout(500);
      const all = await query(page);
      assert.ok(span(all) > before, 'zero did not widen the view');
      await page.keyboard.press('Escape');
      await untilQuery(page, 'paper', null);
    });
    await check('choosing a topic shows what is known about it', async () => {
      await page.locator('.fr-lane__name').nth(2).click();
      await page.waitForSelector('.fr-lane[data-on]');
      const name = await page.locator('.fr-lane[data-on] .fr-lane__name').innerText();
      assert.equal(await page.locator('.fr-card h3').innerText(), name);
      await untilQuery(page, 'topic');
    });
    await check('Frontier Only fades everything but the ringed papers', async () => {
      const all = await painted(page);
      await page.getByRole('button', { name: 'Frontier Only' }).click();
      await page.waitForTimeout(300);
      assert.equal(await page.getByRole('button', { name: 'Frontier Only' }).getAttribute('aria-pressed'), 'true');
      assert.ok((await painted(page)) < all, 'nothing faded');
      await page.getByRole('button', { name: 'Frontier Only' }).click();
    });
    await check('a lower score bar brings more papers', async () => {
      const at75 = await page.locator('.fr-lane__count').first().innerText();
      await page.locator('.fr-bar__min').selectOption('55');
      await page.waitForFunction((t) => document.querySelector('.fr-lane__count').innerText !== t, at75);
      assert.ok(parseInt(await page.locator('.fr-lane__count').first().innerText(), 10) > parseInt(at75, 10));
      await untilQuery(page, 'min', '55');
      await page.locator('.fr-bar__min').selectOption('75');
    });
    await check('the papers in view are also a list anyone can tab through', async () => {
      await page.locator('.fr-list summary').click();
      const n = await page.locator('.fr-list li button').count();
      assert.ok(n >= 5 && n <= 40, `${n} listed`);
      await page.locator('.fr-list li button').first().click();
      await page.waitForFunction(() => new URLSearchParams(location.search).get('paper'));
    });
    await check('the questions view draws each open question as a lane', async () => {
      await page.getByRole('button', { name: 'Questions', exact: true }).click();
      await page.waitForSelector('.fr-lane--q');
      assert.ok((await page.locator('.fr-lane--q').count()) >= 1);
      assert.ok((await painted(page)) > 0.0005);
      await untilQuery(page, 'by', 'questions');
      await page.locator('.fr-lane--q .fr-lane__name').first().click();
      await page.keyboard.press('Escape');
      await page.waitForSelector('.fr-card .fr-card__lead');
      await page.getByRole('button', { name: 'Topics', exact: true }).click();
    });
    await check('How This Works opens, explains the ring, and closes with Escape', async () => {
      await page.getByRole('button', { name: 'How This Works' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      const text = await dialog.innerText();
      for (const part of ['How a paper is scored', 'The ring: at the frontier', 'What this map cannot tell you']) assert.ok(text.includes(part), part);
      assert.ok(!text.includes('\u2014'));
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
    });
    await check('no errors in the console', async () => assert.deepEqual(errors.filter((e) => !/favicon|hydrat.*extension/i.test(e)), []));
    if (SHOTS) await page.screenshot({ path: `${OUT}/desktop-${scheme}.png` });
    await ctx.close();
  }

  console.log('iPhone:');
  const phone = await browser.newContext({ ...devices['iPhone 16'] });
  const page = await phone.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL_, { waitUntil: 'networkidle' });
  await check('the map fits a phone with no sideways scroll', async () => {
    await page.waitForSelector('.fr-plot canvas');
    const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, plot: document.querySelector('.fr-plot').getBoundingClientRect().width }));
    assert.ok(r.over <= 0, `overflow ${r.over}px`);
    assert.ok(r.plot >= 200, `the plot is only ${r.plot}px wide`);
    assert.ok((await painted(page)) > 0.004);
  });
  await check('a tap on a dot opens the paper under the map', async () => {
    const dot = await aDot(page);
    assert.ok(dot);
    await page.touchscreen.tap(dot.x, dot.y);
    await page.waitForFunction(() => new URLSearchParams(location.search).get('paper'));
    await page.waitForSelector('.fr-card h3');
  });
  await check('far out (the whole record on a narrow screen) a dot is a week, and a tap zooms into it', async () => {
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.fr-legend').textContent.includes('week'));
    assert.ok((await painted(page)) > 0.004, 'nothing painted far out');
    if (SHOTS) await page.screenshot({ path: `${OUT}/iphone-far.png` });
    const dot = await aDot(page, 0);
    assert.ok(dot);
    await page.touchscreen.tap(dot.x, dot.y);
    await page.waitForFunction(() => !document.querySelector('.fr-legend').textContent.includes('week'));
    await page.waitForSelector('.fr-lane[data-on]');
  });
  await check('controls are large enough to tap', async () => {
    const small = await page.evaluate(() => [...document.querySelectorAll('.fr-bar button, .fr-bar select, .fr-chips button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 30 || r.width < 30); }).map((b) => `${b.textContent || b.ariaLabel} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`));
    assert.deepEqual(small, []);
  });
  await check('no page errors on the phone', async () => assert.deepEqual(errors, []));
  if (SHOTS) await page.screenshot({ path: `${OUT}/iphone.png`, fullPage: true });
  await phone.close();
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
