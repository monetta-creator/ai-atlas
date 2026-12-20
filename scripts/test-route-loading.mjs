// The wait between pages: app/loading.tsx must have its styles (the sheet was
// dropped once and the bare word "Loading" showed on every click), and the
// hover prefetch must never ask for a route handler. No DB, no network.
// Run: node scripts/test-route-loading.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

let pass = 0; let fail = 0;
function check(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); }
}

const loading = readFileSync('app/loading.tsx', 'utf8');
const css = readdirSync('app/styles').filter((f) => f.endsWith('.css')).map((f) => readFileSync(`app/styles/${f}`, 'utf8')).join('\n');

check('every class in app/loading.tsx has a rule', () => {
  const classes = [...loading.matchAll(/className="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/));
  assert.ok(classes.length >= 2, 'loading.tsx names its classes');
  for (const c of classes) assert.ok(new RegExp(`\\.${c}[\\s{:,.]`).test(css), `no style rule for .${c}`);
});

check('the word is for screen readers only', () => {
  const words = [...loading.matchAll(/<span className="([^"]*)">([^<]+)<\/span>/g)];
  assert.ok(words.length >= 1);
  for (const [, cls] of words) assert.ok(cls.split(/\s+/).includes('sr-only'), 'visible text in the loading boundary');
});

check('the bar waits before it shows', () => {
  const rule = /\.route-loading \{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(rule, /opacity: 0/);
  assert.match(rule, /animation: route-loading-in [^;]* \d+ms forwards/);
});

const src = readFileSync('components/shell/IntentPrefetch.tsx', 'utf8');
const m = /const SKIP = \/(.+)\/i;/.exec(src);
check('the prefetch skip rule covers every route handler', () => {
  assert.ok(m, 'SKIP not found');
  const SKIP = new RegExp(m[1], 'i');
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name === 'route.ts' ? [`${dir}`] : []);
  const handlers = walk('app').map((d) => d.replace(/^app/, '').replace(/\[[^\]]+\]/g, 'x') || '/');
  assert.ok(handlers.length > 20);
  const missed = handlers.filter((h) => !SKIP.test(h));
  assert.deepEqual(missed, [], `route handlers the prefetch would call: ${missed.join(', ')}`);
});

check('ordinary pages are prefetched', () => {
  const SKIP = new RegExp(m[1], 'i');
  for (const p of ['/', '/research', '/signals/3f2a', '/newsletters/people', '/datasets/briefcase', '/savant/2026-12-18', '/q/agents', '/account', '/sharepoint', '/apiary']) {
    assert.ok(!SKIP.test(p), `${p} is skipped`);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
