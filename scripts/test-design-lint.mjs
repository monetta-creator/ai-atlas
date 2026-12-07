// Design lint for app/styles (Native redesign, 2026-12-06). Plain node.
//
// Flags the old Broadsheet devices and the generic AI tells in CSS, per sheet:
//   error  font-size under 11px (the accessibility floor; cqw/em/% skipped)
//   error  text-transform: uppercase (caps kickers and labels)
//   error  letter-spacing over 0.06em (caps tracking)
//   error  var(--font-headline) (the retired Anton voice; use --font-display)
//   error  dot-grid / crosshair backgrounds (radial-gradient on body or a ground)
//   warn   raw colour literals outside tokens.css (prefer a token)
//   info   var(--font-mono) uses (mono is for code, record codes and figures)
//
// Run on everything:            node scripts/test-design-lint.mjs
// Run on named sheets:          node scripts/test-design-lint.mjs app/styles/edition.css
// The process fails only for sheets on the MIGRATED list (a ratchet): a sheet
// joins the list when its surface is restyled, and must stay clean after.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATED = new Set([
  'tokens.css', 'base.css', 'components.css', 'kit.css', 'shell.css', 'dialogs.css',
  'savant-control.css', // Savant control panel (2026-12-06)
  'signal-board.css', 'paper-reader.css', 'tooling.css', 'supply-chain.css', // F2 signals and engines
  'datasets.css', 'briefcase.css', 'accounts.css', 'education.css', 'capabilities.css', 'costs-deck.css', 'showcase.css', 'about.css', 'agent.css', // F4 data, people, about, admin
  'ask.css', 'feedback.css', 'model-run.css', // main session: chat, dialogs, run panels
  'edition.css', 'savant.css', 'field-report.css', 'reports.css', // F3 editorial products
  'records.css', 'concepts.css', 'traceroute.css', // F1 records
]);
const ALLOW_UPPERCASE = new Set([]); // add 'sheet.css:selector' with a reason if ever needed

const dir = new URL('../app/styles/', import.meta.url).pathname;
const args = process.argv.slice(2);
const files = args.length ? args.map((a) => a.replace(/^.*app\/styles\//, '')) : readdirSync(dir).filter((f) => f.endsWith('.css'));

let failed = 0;
for (const f of files) {
  const raw = readFileSync(join(dir, f), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const lines = css.split('\n');
  const errors = []; const warns = []; let mono = 0;
  lines.forEach((line, i) => {
    const at = `${f}:${i + 1}`;
    for (const m of line.matchAll(/font-size:\s*([\d.]+)px/g)) if (+m[1] < 11) errors.push(`${at} font-size ${m[1]}px (floor 11px)`);
    for (const m of line.matchAll(/font:\s*(?:[a-z0-9 ]+\s)?([\d.]+)px/g)) if (+m[1] < 11) errors.push(`${at} font shorthand ${m[1]}px (floor 11px)`);
    if (/text-transform:\s*uppercase/.test(line) && !ALLOW_UPPERCASE.has(`${f}:${i + 1}`)) errors.push(`${at} text-transform: uppercase`);
    for (const m of line.matchAll(/letter-spacing:\s*([\d.]+)em/g)) if (+m[1] > 0.06) errors.push(`${at} letter-spacing ${m[1]}em (caps tracking)`);
    if (/var\(--font-headline\)/.test(line) && f !== 'tokens.css') errors.push(`${at} var(--font-headline) (use --font-display)`);
    if (/radial-gradient\([^)]*0\.9px|background-size:\s*26px 26px/.test(line)) errors.push(`${at} dot-grid background`);
    if (f !== 'tokens.css') for (const m of line.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/g)) warns.push(`${at} colour literal ${m[0]}`);
    mono += (line.match(/var\(--font-mono\)/g) ?? []).length;
  });
  const strict = MIGRATED.has(f);
  const status = errors.length ? (strict ? 'FAIL' : 'todo') : 'ok';
  console.log(`${status.padEnd(4)} ${f}  errors ${errors.length} · colour literals ${warns.length} · mono ${mono}${strict ? ' · migrated' : ''}`);
  if (errors.length && (args.length || strict)) for (const e of errors.slice(0, args.length ? 200 : 12)) console.log(`       ${e}`);
  if (args.length && warns.length) for (const w of warns.slice(0, 40)) console.log(`       warn ${w}`);
  if (errors.length && strict) failed++;
}
if (failed) { console.log(`\n${failed} migrated sheet(s) regressed`); process.exit(1); }
