// The name a reader sees (lib/brand.ts): Halftone everywhere, with the old
// name still recognised in saved reports. No DB, no network.
// Run: node scripts/test-brand.mjs
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { BRAND_NAME, ONE_LINER, currentName, isBrandName, isDefaultReportTitle, withCurrentName } from '../lib/brand.ts';

let pass = 0; let fail = 0;
function check(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${e.message}`); }
}

// Lines that must keep the old word: they match text saved before the rename,
// or go to another company's server.
const KEEP = [
  ['lib/brand.ts', 'The AI Atlas'], ['lib/brand.ts', 'AI Atlas'], ['lib/brand.ts', 'RegExp'], ['lib/brand.ts', 'BRAND_NAME]'], ['lib/brand.ts', "includes('Atlas')"],
  ['components/ask/answer.tsx', 'BEYOND_LABEL_RE'],
  ['lib/edition/markets.ts', 'User-Agent'],
];

check('no text a reader or a model sees still says Atlas', () => {
  const files = execSync("git ls-files app components lib | grep -E '\\.(ts|tsx)$'", { encoding: 'utf8' }).trim().split('\n');
  const left = [];
  for (const f of files) {
    let block = false;
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      const t = line.trim();
      if (/^(\/\*|\{\/\*)/.test(t) && !t.includes('*/')) { block = true; return; }
      if (block) { if (t.includes('*/')) block = false; return; }
      if (/^(\/\/|\*|\/\*|\{\/\*)/.test(t)) return;
      const code = line.replace(/([;,{}\])])\s+\/\/\s.*$/, '$1');
      if (!/(?:(?<![\w$/@.-])|(?<=\\n))(?:Atlas|ATLAS)(?![\w$/])/.test(code)) return;
      if (!KEEP.some(([file, text]) => file === f && line.includes(text))) left.push(`${f}:${i + 1}: ${t.slice(0, 120)}`);
    });
  }
  assert.deepEqual(left, []);
});
check('the name and the one-liner are fit to print', () => {
  assert.equal(BRAND_NAME, 'Halftone');
  assert.ok(ONE_LINER.startsWith(BRAND_NAME) && ONE_LINER.endsWith('.') && !ONE_LINER.includes('\u2014'));
});
check('reports saved under the old name are still recognised', () => {
  for (const t of ['AI Atlas Report - Sep 1 to Sep 7', 'AI Atlas Report 2026-09-01 to 2026-09-07', 'Halftone Report, Dec 1 to Dec 7']) assert.ok(isDefaultReportTitle(t), t);
  for (const t of ['Agents leave the lab', 'Halftone prints return', '']) assert.ok(!isDefaultReportTitle(t), t);
  assert.ok(isBrandName('Halftone') && isBrandName('The AI Atlas') && !isBrandName('arxiv.org') && !isBrandName(null));
});
check('text saved before the rename reads with the new name, in whole sentences', () => {
  for (const [was, now] of [
    ['The Atlas holds no signal that', 'Halftone holds no signal that'],
    ["straight into the Atlas's live evidence base", "straight into Halftone's live evidence base"],
    ['in The AI Atlas matched this thesis', 'in Halftone matched this thesis'],
    ['That fits the Atlas finding that', 'That fits the Halftone finding that'],
    ['The Atlas position that <a href="/claim/6.3">', 'The Halftone position that <a href="/claim/6.3">'],
    ['The Atlas records a growing body', 'Halftone records a growing body'],
    ['No Atlas claim mapping exists; 38 of 141 Atlas signals matched', 'No Halftone claim mapping exists; 38 of 141 Halftone signals matched'],
    ['two separate Atlas questions', 'two separate Halftone questions'],
  ]) assert.equal(currentName(was), now);
});
check("another company's Atlas is never renamed", () => {
  for (const t of [
    "Huawei's Atlas 900 A3 SuperPoD scales", 'the Atlas 960 SuperPoD now scales', 'AlphaGenome Atlas, a database', 'MongoDB Atlas and Neptune',
    'on MCP-Atlas and SWE-Atlas-QnA', 'ChatGPT Atlas', 'Atlas Merchant Capital', "Salesforce's the Atlas Reasoning Engine", 'Akto Atlas (employee AI usage)', 'atlas_signal', '/datasets/atlas',
  ]) assert.equal(currentName(t), t);
});
check('a whole row: every string, nothing else touched', () => {
  const at = new Date(0);
  const row = { title: 'What the Atlas says', n: 3, at, none: null, pack: { list: [{ publisher: 'The AI Atlas', href: '/q/atlas' }] } };
  const out = withCurrentName(row);
  assert.deepEqual(out, { title: 'What Halftone says', n: 3, at, none: null, pack: { list: [{ publisher: 'Halftone', href: '/q/atlas' }] } });
  assert.equal(out.at, at);
  assert.equal(row.title, 'What the Atlas says');
});
check('the names nobody sees did not move', () => {
  assert.ok(readFileSync('lib/accounts/core.ts', 'utf8').includes('the-ai-atlas/accounts'));
  assert.ok(readFileSync('lib/auth.ts', 'utf8').includes('atlas_admin'));
  assert.ok(execSync('git grep -il "x-atlas-key" -- lib app', { encoding: 'utf8' }).trim().length > 0);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
