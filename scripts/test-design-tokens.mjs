// Design token contract (2026-12-06, the Native redesign). Plain node, no deps.
//
// Reads app/styles/tokens.css and checks, for the light appearance, the
// system-dark appearance and the forced-dark appearance:
//   1. every semantic token the kit relies on is defined (docs/design-system.md),
//   2. every legacy alias still resolves, so un-migrated surfaces keep working,
//   3. computed WCAG contrast: every text token >= 4.5:1 on each ground it can
//      sit on, every -text hue >= 4.5:1 on the grounds and on a 12% tint of
//      its own hue, the accent fill under white text >= 4.5:1, control edges
//      (--border) >= 3:1,
//   4. the system-dark and forced-dark blocks define identical values.
// Run: node scripts/test-design-tokens.mjs
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/styles/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

let failures = 0;
let checks = 0;
const fail = (msg) => { failures++; console.log(`  FAIL ${msg}`); };
const ok = (cond, msg) => { checks++; if (!cond) fail(msg); };

// ---- block extraction -------------------------------------------------------
function blockAfter(src, startIdx) {
  // startIdx points at '{'; returns [body, endIdx]
  let depth = 0;
  for (let i = startIdx; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return [src.slice(startIdx + 1, i), i]; }
  }
  throw new Error('unbalanced braces in tokens.css');
}
function decls(body) {
  const out = {};
  for (const m of body.matchAll(/(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
function topLevelRootBlocks(src) {
  // ':root {' blocks that are not nested inside an at-rule
  const out = {};
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') {
      const head = src.slice(src.lastIndexOf('}', i - 1) + 1, i).trim();
      if (depth === 0 && /^:root$/.test(head)) {
        const [body, end] = blockAfter(src, i);
        Object.assign(out, decls(body));
        i = end;
        continue;
      }
      depth++;
    } else if (ch === '}') depth = Math.max(0, depth - 1);
  }
  return out;
}
function selectorBlock(src, re) {
  const m = re.exec(src);
  if (!m) return null;
  const brace = src.indexOf('{', m.index + m[0].length - 1);
  return decls(blockAfter(src, brace)[0]);
}
function mediaInner(src, mediaRe, innerRe) {
  const m = mediaRe.exec(src);
  if (!m) return null;
  const brace = src.indexOf('{', m.index);
  const [body] = blockAfter(src, brace);
  return selectorBlock(body, innerRe);
}

const light = topLevelRootBlocks(css);
const darkAuto = mediaInner(css, /@media\s*\(prefers-color-scheme:\s*dark\)/, /:root:not\(\[data-theme="light"\]\)\s*\{/);
const darkForced = selectorBlock(css, /:root\[data-theme="dark"\]\s*\{/);

console.log('tokens.css blocks');
ok(Object.keys(light).length > 50, `light :root defines ${Object.keys(light).length} tokens (expected > 50)`);
ok(darkAuto && Object.keys(darkAuto).length > 20, 'system-dark block exists under @media (prefers-color-scheme: dark) :root:not([data-theme="light"])');
ok(darkForced && Object.keys(darkForced).length > 20, 'forced-dark block exists at :root[data-theme="dark"]');
if (darkAuto && darkForced) {
  const keys = new Set([...Object.keys(darkAuto), ...Object.keys(darkForced)]);
  for (const k of keys) ok(darkAuto[k] === darkForced[k], `dark blocks differ on ${k}: "${darkAuto[k]}" vs "${darkForced[k]}"`);
}

// ---- required names ---------------------------------------------------------
const REQUIRED = [
  // grounds and materials
  '--bg', '--bg-elevated', '--bg-sunken', '--window', '--sidebar', '--sidebar-solid', '--toolbar-fill',
  '--material-blur', '--material-saturate', '--material-fill', '--material-solid',
  '--fill-1', '--fill-2', '--fill-3', '--segment-on',
  // text, lines, accent
  '--text-1', '--text-2', '--text-3', '--text-on-accent', '--separator', '--separator-strong', '--border',
  '--accent', '--accent-hover', '--accent-soft', '--accent-text', '--focus',
  // evidence + status
  '--supports', '--contradicts', '--neutral', '--supports-text', '--contradicts-text', '--neutral-text',
  '--positive', '--warning', '--critical', '--positive-text', '--warning-text', '--critical-text',
  // type
  '--font-ui', '--font-text', '--font-display', '--font-mono',
  '--text-11', '--text-12', '--text-13', '--text-15', '--text-17', '--text-22', '--text-28', '--text-36',
  '--lh-11', '--lh-12', '--lh-13', '--lh-15', '--lh-17', '--lh-22', '--lh-28', '--lh-36',
  '--weight-regular', '--weight-medium', '--weight-semibold', '--weight-bold', '--measure',
  // space and size
  '--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6', '--space-7', '--space-8', '--space-9', '--space-10',
  '--control-sm', '--control-md', '--control-lg', '--sidebar-w', '--inspector-w', '--toolbar-h', '--content-w',
  // shape, depth, motion
  '--radius-xs', '--radius-sm', '--radius-md', '--radius-lg', '--radius-xl', '--radius-full',
  '--shadow-1', '--shadow-2', '--shadow-3', '--shadow-4',
  '--dur-1', '--dur-2', '--dur-3', '--dur-4', '--ease-out', '--ease-in-out', '--ease-spring',
  // domain hues (theme-neutral marks) and their text-safe variants
  '--heat-0', '--heat-1', '--heat-2', '--heat-3', '--heat-4', '--heat-against',
  '--heat-0-text', '--heat-1-text', '--heat-2-text', '--heat-3-text', '--heat-4-text', '--heat-against-text',
  '--siglens-market', '--siglens-labor', '--siglens-geopolitics', '--siglens-regulatory', '--siglens-capability', '--siglens-society',
  '--siglens-market-text', '--siglens-labor-text', '--siglens-geopolitics-text', '--siglens-regulatory-text', '--siglens-capability-text', '--siglens-society-text',
];
// Legacy names every un-migrated sheet still reads (re-pointed, never removed
// until a grep shows zero uses).
const LEGACY = ['--ink', '--dim', '--faint-ink', '--line', '--ink-faint', '--surface', '--frame', '--radius',
  '--font-body', '--font-headline', '--maxw', '--gap', '--card-pad', '--ease', '--ease-soft', '--safe-bottom', '--line-strong', '--surface-2', '--danger'];

console.log('required tokens');
for (const k of REQUIRED) ok(k in light, `light defines ${k}`);
console.log('legacy aliases');
for (const k of LEGACY) ok(k in light, `light defines legacy ${k}`);

// ---- colour resolution ------------------------------------------------------
function resolve(name, table, seen = new Set()) {
  if (seen.has(name)) throw new Error(`cycle at ${name}`);
  seen.add(name);
  let v = table[name];
  if (v === undefined) return undefined;
  const ref = /^var\((--[a-zA-Z0-9-]+)\)$/.exec(v);
  if (ref) return resolve(ref[1], table, seen);
  return v;
}
function parseColor(v) {
  if (!v) return null;
  v = v.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(v);
  if (m) { const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16)); return { r, g, b, a: 1 }; }
  m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return { r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16), a: 1 };
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(v);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
}
const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const THEMES = [
  ['light', light],
  ['dark (system)', { ...light, ...(darkAuto ?? {}) }],
  ['dark (forced)', { ...light, ...(darkForced ?? {}) }],
];

const TEXT = ['--text-1', '--text-2', '--text-3', '--accent-text', '--supports-text', '--contradicts-text', '--neutral-text',
  '--positive-text', '--warning-text', '--critical-text', '--ink', '--dim', '--faint-ink'];
const HUE_TEXT = [
  ['--heat-0', '--heat-0-text'], ['--heat-1', '--heat-1-text'], ['--heat-2', '--heat-2-text'], ['--heat-3', '--heat-3-text'],
  ['--heat-4', '--heat-4-text'], ['--heat-against', '--heat-against-text'],
  ['--supports', '--supports-text'], ['--contradicts', '--contradicts-text'], ['--accent', '--accent-text'],
  ['--siglens-market', '--siglens-market-text'], ['--siglens-labor', '--siglens-labor-text'],
  ['--siglens-geopolitics', '--siglens-geopolitics-text'], ['--siglens-regulatory', '--siglens-regulatory-text'],
  ['--siglens-capability', '--siglens-capability-text'], ['--siglens-society', '--siglens-society-text'],
];
const GROUNDS = ['--bg', '--bg-elevated', '--bg-sunken'];

const report = [];
for (const [label, t] of THEMES) {
  console.log(`contrast · ${label}`);
  const col = (n) => parseColor(resolve(n, t));
  const window_ = col('--window');
  const grounds = GROUNDS.map((g) => [g, col(g)]);
  for (const [g, c] of grounds) ok(c && c.a === 1, `${label}: ${g} is an opaque colour (${resolve(g, t)})`);
  // the sidebar material composited over the window ground
  const side = col('--sidebar');
  if (side && window_) grounds.push(['--sidebar/--window', over(side, window_)]);
  for (const name of TEXT) {
    const c = col(name);
    ok(!!c, `${label}: ${name} parses as a colour (${resolve(name, t)})`);
    if (!c) continue;
    for (const [g, gc] of grounds) {
      if (!gc) continue;
      if (g === '--sidebar/--window' && !['--text-1', '--text-2', '--text-3', '--accent-text', '--ink', '--dim', '--faint-ink'].includes(name)) continue;
      const r = ratio(over(c, gc), gc);
      ok(r >= 4.5, `${label}: ${name} on ${g} = ${r.toFixed(2)} (need 4.5)`);
      if (name === '--text-3' || name === '--accent-text') report.push(`${label} ${name} on ${g}: ${r.toFixed(2)}`);
    }
  }
  for (const [hue, txt] of HUE_TEXT) {
    const h = col(hue); const c = col(txt);
    ok(!!h && !!c, `${label}: ${hue} and ${txt} parse`);
    if (!h || !c) continue;
    const bg = col('--bg');
    const tint = over({ ...h, a: 0.12 }, bg);
    const r = ratio(over(c, tint), tint);
    ok(r >= 4.5, `${label}: ${txt} on a 12% ${hue} tint = ${r.toFixed(2)} (need 4.5)`);
    for (const [g, gc] of grounds.slice(0, 3)) {
      const rr = ratio(over(c, gc), gc);
      ok(rr >= 4.5, `${label}: ${txt} on ${g} = ${rr.toFixed(2)} (need 4.5)`);
    }
  }
  const acc = col('--accent'); const onAcc = col('--text-on-accent');
  if (acc && onAcc) {
    const r = ratio(onAcc, acc);
    ok(r >= 4.5, `${label}: --text-on-accent on --accent = ${r.toFixed(2)} (need 4.5)`);
    report.push(`${label} --text-on-accent on --accent: ${r.toFixed(2)}`);
  }
  const border = col('--border'); const bg = col('--bg');
  if (border && bg) {
    const r = ratio(over(border, bg), bg);
    ok(r >= 3, `${label}: --border on --bg = ${r.toFixed(2)} (need 3.0 for control edges)`);
  }
}

console.log('\n' + report.join('\n'));
console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
