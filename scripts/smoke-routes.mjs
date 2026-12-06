// Route smoke for the redesign (2026-12-06), local only: loads every static
// page route under app/ (plus a few real detail pages) from a running server
// and reports the status code and any rendered error. Read-only GETs.
// Run: node scripts/smoke-routes.mjs [base=http://localhost:3100]
// Cookies: SMOKE_COOKIE="name=value" to load the pages as a signed-in viewer.
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const base = process.argv[2] ?? 'http://localhost:3100';
const appDir = new URL('../app/', import.meta.url).pathname;
const cookie = process.env.SMOKE_COOKIE;

function pages(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'api' && !name.startsWith('_')) out.push(...pages(p)); }
    else if (name === 'page.tsx') out.push(p);
  }
  return out;
}

const DETAIL = [
  '/claim/3.3', '/claim/3.7', '/bridge/B1', '/q/unit-economics', '/q/labor', '/concepts', '/datasets/signals',
  '/education', '/reports', '/savant', '/field-reports', '/blotter/archive', '/tooling/table', '/research', '/scout',
];
const routes = new Set(DETAIL);
for (const file of pages(appDir)) {
  const rel = '/' + relative(appDir, file).replace(/\/?page\.tsx$/, '');
  if (rel.includes('[')) continue; // dynamic: covered by DETAIL
  routes.add(rel === '/' ? '/' : rel.replace(/\/$/, ''));
}

const results = [];
for (const r of [...routes].sort()) {
  const t0 = Date.now();
  try {
    const res = await fetch(base + r, { redirect: 'manual', headers: cookie ? { cookie } : {} });
    const body = res.status === 200 ? await res.text() : '';
    const err = /Application error|Unhandled Runtime Error|Internal Server Error|digest=/i.test(body);
    results.push({ r, status: res.status, ms: Date.now() - t0, err, loc: res.headers.get('location') });
  } catch (e) {
    results.push({ r, status: 0, ms: Date.now() - t0, err: true, loc: String(e.message) });
  }
}
let bad = 0;
for (const x of results) {
  const flag = x.err || x.status >= 500 || x.status === 0 ? 'FAIL' : x.status >= 300 && x.status < 400 ? 'redir' : x.status === 404 ? '404' : 'ok';
  if (flag === 'FAIL') bad++;
  console.log(`${flag.padEnd(5)} ${String(x.status).padEnd(4)} ${String(x.ms).padStart(5)}ms  ${x.r}${x.loc ? `  -> ${x.loc}` : ''}`);
}
console.log(`\n${results.length} routes, ${bad} failing`);
if (bad) process.exit(1);
