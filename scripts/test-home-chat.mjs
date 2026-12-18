// Tests for the chat home (2026-12-06): lib/ask/home.ts (which engine answers
// a turn, the composer's audience, the greeting) plus source checks that keep
// the move whole: / renders the chat, /ask redirects, nothing links to /ask,
// the frozen pages stay reachable, the confidence editor stays off the claim
// and bridge pages. Pure and DB-free.
// Run: node scripts/test-home-chat.mjs

import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  ENGINE_ENDPOINT, wantsLegacy, needsV2, pickEngine, chatAudience,
  partOfDay, firstName, greetingFor, easternHour,
} from '../lib/ask/home.ts';

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
    console.log(`  ok  ${name}`);
  } catch (e) {
    fail += 1;
    console.error(`FAIL  ${name}\n      ${e.message}`);
  }
}

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), 'utf8');

console.log('lib/ask/home: engine choice');

// Every mode x legacy x needsV2 combination, spelled out.
const ENGINE_TABLE = [
  ['admin', false, false, 'v2'],
  ['admin', false, true, 'v2'],
  ['admin', true, false, 'deep'],
  ['admin', true, true, 'v2'],
  ['portal', false, false, 'v2'],
  ['portal', false, true, 'v2'],
  ['portal', true, false, 'quick'],
  ['portal', true, true, 'v2'],
  ['locked', false, false, null],
  ['locked', false, true, null],
  ['locked', true, false, null],
  ['locked', true, true, null],
];
for (const [mode, legacy, v2, want] of ENGINE_TABLE) {
  check(`pickEngine(${mode}, legacy=${legacy}, needsV2=${v2}) = ${want}`, () => {
    assert.equal(pickEngine(mode, { legacy, needsV2: v2 }), want);
  });
}

check('every engine has an endpoint, and v2 is /api/ask/v2', () => {
  assert.deepEqual(Object.keys(ENGINE_ENDPOINT).sort(), ['deep', 'quick', 'v2']);
  assert.equal(ENGINE_ENDPOINT.v2, '/api/ask/v2');
  assert.equal(ENGINE_ENDPOINT.deep, '/api/ask/deep');
  assert.equal(ENGINE_ENDPOINT.quick, '/api/portal/ask');
});

check('each endpoint has a route file', () => {
  for (const ep of Object.values(ENGINE_ENDPOINT)) {
    assert.ok(existsSync(path.join(root, 'app', ep, 'route.ts')), `${ep} has no route.ts`);
  }
});

const LEGACY_TABLE = [
  ['', false], ['?v=1', true], ['?v=2', false], ['?v=0', false], ['?v=', false], ['?v=11', false],
  ['?q=hello&v=1', true], ['?v=1&q=hello', true], ['?V=1', false], ['v=1', true], ['?v=one', false],
  ['?x=1', false], ['?v=1&v=2', true],
];
for (const [search, want] of LEGACY_TABLE) {
  check(`wantsLegacy(${JSON.stringify(search)}) = ${want}`, () => {
    assert.equal(wantsLegacy(search), want);
  });
}

const NEEDS_TABLE = [
  ['what moved this week', false, false, false],
  ['/brief agents', false, false, true],
  ['   /brief agents', false, false, true],
  ['@field-report banks and agents', false, false, true],
  ['  @savant', false, false, true],
  ['email me at a@b.com', false, false, false],
  ['a/b testing of models', false, false, false],
  ['what moved this week', true, false, true],
  ['what moved this week', false, true, true],
  ['', false, false, false],
  ['/', false, false, true],
  ['@', false, false, true],
];
for (const [text, enhanced, picked, want] of NEEDS_TABLE) {
  check(`needsV2(${JSON.stringify(text)}, enhanced=${enhanced}, picked=${picked}) = ${want}`, () => {
    assert.equal(needsV2(text, enhanced, picked), want);
  });
}

check('needsV2 defaults pickedModel to false', () => {
  assert.equal(needsV2('hello', false), false);
});

for (const [mode, want] of [['admin', 'admin'], ['portal', 'keyholder'], ['locked', null]]) {
  check(`chatAudience(${mode}) = ${want}`, () => assert.equal(chatAudience(mode), want));
}

console.log('lib/ask/home: greeting');

for (let h = 0; h < 24; h++) {
  const want = h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : 'evening';
  check(`partOfDay(${h}) = ${want}`, () => assert.equal(partOfDay(h), want));
}

const NAME_TABLE = [
  ['Jane Doe', 'Jane'],
  ['  Jane   Doe ', 'Jane'],
  ['Jane', 'Jane'],
  ['', null],
  ['   ', null],
  [null, null],
  [undefined, null],
  ['jane@example.com', null],
  ['x'.repeat(41), null],
  ['x'.repeat(40), 'x'.repeat(40)],
  ['Ana-María López', 'Ana-María'],
];
for (const [name, want] of NAME_TABLE) {
  check(`firstName(${JSON.stringify(name)}) = ${JSON.stringify(want)}`, () => assert.equal(firstName(name), want));
}

check('greetingFor with a name', () => assert.equal(greetingFor(9, 'Jane Doe'), 'Good morning, Jane'));
check('greetingFor without a name', () => assert.equal(greetingFor(14, null), 'Good afternoon'));
check('greetingFor at midnight', () => assert.equal(greetingFor(0), 'Good evening'));
check('greetingFor never carries an em dash', () => {
  for (let h = 0; h < 24; h++) assert.ok(!greetingFor(h, 'Jane').includes('—'));
});

// 2026-12-06 is standard time (UTC-5); 2026-07-01 is daylight time (UTC-4).
const HOUR_TABLE = [
  ['2026-12-06T05:00:00Z', 0],
  ['2026-12-06T14:30:00Z', 9],
  ['2026-12-06T23:59:00Z', 18],
  ['2026-12-07T04:59:00Z', 23],
  ['2026-07-01T04:00:00Z', 0],
  ['2026-07-01T16:00:00Z', 12],
  ['2026-07-01T03:59:00Z', 23],
];
for (const [iso, want] of HOUR_TABLE) {
  check(`easternHour(${iso}) = ${want}`, () => assert.equal(easternHour(new Date(iso)), want));
}

console.log('the chat home, source checks');

check('app/page.tsx renders the chat workspace, not the widget board', () => {
  const src = read('app/page.tsx');
  assert.match(src, /<AskWorkspace/);
  assert.match(src, /className="ask-page"/, 'the viewport layout keys on .ask-page (app/styles/ask.css)');
  assert.doesNotMatch(src, /WidgetBoard|LobbyAsk/);
  assert.match(src, /export const dynamic = 'force-dynamic'/);
});

check('the home page passes a server-built greeting (no client randomness)', () => {
  const src = read('app/page.tsx');
  assert.match(src, /greetingFor\(easternHour\(new Date\(\)\)/);
  assert.doesNotMatch(src, /Math\.random/);
});

check('a signed-out visitor is never greeted by an account name', () => {
  assert.match(read('app/page.tsx'), /mode === 'locked' \? null : session\?\.name/);
});

check('the old /ask page is gone and next.config.ts redirects /ask to / (temporary)', () => {
  assert.ok(!existsSync(path.join(root, 'app/ask/page.tsx')));
  const cfg = read('next.config.ts');
  assert.match(cfg, /source: "\/ask", destination: "\/", permanent: false/);
});

check('the unlock action still lives at app/ask/actions.ts and lands on /', () => {
  const src = read('app/ask/actions.ts');
  assert.match(src, /'use server'/);
  assert.match(src, /redirect\(next \? safePath\(next\) : '\/'\)/);
});

check('the frozen lobby is reachable at /lobby, noindex, with a delete date', () => {
  const src = read('app/lobby/page.tsx');
  assert.match(src, /FROZEN 2026-12-06, delete after 2026-12-20/);
  assert.match(src, /index: false/);
});

for (const p of ['app/ops/page.tsx', 'app/worldview/page.tsx', 'app/calibration/page.tsx']) {
  check(`${p} still exists during the freeze`, () => assert.ok(existsSync(path.join(root, p))));
}

check('the workspace picks its engine through lib/ask/home.ts, with no v2 toggle left', () => {
  const ws = read('components/ask/AskWorkspace.tsx');
  assert.match(ws, /pickEngine\(mode,/);
  assert.match(ws, /ENGINE_ENDPOINT\[engine\]/);
  assert.doesNotMatch(ws, /v2On|setV2On|onToggleV2/);
  const comp = read('components/ask/AskComposer.tsx');
  assert.doesNotMatch(comp, /v2On|onToggleV2|'v2 chat'/);
});

check('signed-out visitors get the sign-in panel, which links to /login and never redirects', () => {
  const ws = read('components/ask/AskWorkspace.tsx');
  assert.match(ws, /<SignInPanel keyState=\{keyState\} \/>/);
  const panel = read('components/ask/SignInPanel.tsx');
  assert.match(panel, /href="\/login\?next=%2F"/);
  assert.doesNotMatch(panel, /redirect\(|router\.push/);
  assert.match(panel, /<PortalUnlock/);
  assert.ok(!/—/.test(panel), 'no em dash in user-facing text');
});

check('keyholders get the skills autocomplete (chatAudience), not null', () => {
  assert.match(read('components/ask/AskWorkspace.tsx'), /audience=\{chatAudience\(mode\)\}/);
});

check('the box is named Halftone in the UI', () => {
  assert.match(read('components/ask/AskRail.tsx'), />Halftone</);
  assert.match(read('components/ask/AskComposer.tsx'), /'Ask Halftone anything it tracks'/);
  assert.match(read('components/ask/AskStarters.tsx'), /greeting \|\| 'Halftone'/);
});

check('the installed web app opens on /', () => {
  assert.match(read('app/manifest.ts'), /start_url: '\/'/);
});

check('the confidence editor is off the claim and bridge pages', () => {
  for (const p of ['app/claim/[code]/page.tsx', 'app/bridge/[code]/page.tsx']) {
    const src = read(p);
    assert.doesNotMatch(src, /ConfidenceEditor/, p);
    assert.doesNotMatch(src, /evidenceOptions/, p);
  }
});

// Nothing in the app links to /ask (it would only bounce through the redirect).
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|mts)$/.test(name)) out.push(full);
  }
  return out;
}
const SOURCES = ['app', 'components', 'lib'].flatMap((d) => walk(path.join(root, d)));
check('no app, component or lib file links to /ask (only /api/ask/* routes remain)', () => {
  const bad = [];
  for (const f of SOURCES) {
    const src = readFileSync(f, 'utf8');
    if (/['"`]\/ask(\?|['"`])/.test(src) || /href="\/ask"/.test(src)) bad.push(path.relative(root, f));
  }
  assert.deepEqual(bad, []);
});

check('the data-handling page no longer calls v2 "being tested"', () => {
  const src = read('app/about/data-handling/page.tsx');
  assert.doesNotMatch(src, /being tested/);
  assert.match(src, /chat on the home page/);
});

console.log(`\n${pass} passed · ${fail} failed`);
process.exit(fail ? 1 : 0);
