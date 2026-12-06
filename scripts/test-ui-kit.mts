// Render test for the kit primitives (components/ui, Native redesign 2026-12-06).
// Server-renders each primitive to static HTML and checks the classes, roles
// and ARIA it promises (docs/design-system.md). No DOM, no browser.
// Run: npx -y tsx scripts/test-ui-kit.mts
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Badge, Button, ButtonLink, Checkbox, Chip, Dir, Empty, Field, Icon, ICON_NAMES, IconButton, InlineTally, Input,
  Inspector, Kbd, MenuButton, Meter, Progress, Segmented, Spark, Spinner, Stat, Switch, Tally,
} from '../components/ui';

// Loosely typed on purpose: the checks below are about the rendered markup, and
// passing children positionally keeps each case on one line.
const h = createElement as unknown as (type: unknown, props?: Record<string, unknown> | null, ...children: unknown[]) => ReactElement;

let checks = 0;
let failures = 0;
function ok(cond: unknown, msg: string) {
  checks++;
  if (!cond) { failures++; console.log(`  FAIL ${msg}`); }
}
const html = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => {};

console.log('icons');
for (const name of ICON_NAMES) {
  const out = html(h(Icon, { name }));
  ok(/<svg class="icon"/.test(out) && /aria-hidden="true"/.test(out), `icon ${name} renders a hidden svg`);
  ok(/<(path|circle|rect|ellipse|line)/.test(out), `icon ${name} has drawing`);
}
ok(/class="icon icon--20"/.test(html(h(Icon, { name: 'search', size: 20 }))), 'icon size 20 adds icon--20');
ok(/role="img"[^>]*aria-label="Search"/.test(html(h(Icon, { name: 'search', label: 'Search' }))), 'a labelled icon is an img with its label');

console.log('buttons');
const primary = html(h(Button, { variant: 'primary' }, 'Save Changes'));
ok(/class="btn btn--primary"/.test(primary) && /type="button"/.test(primary), 'primary button classes and type');
ok(/class="btn btn--secondary"/.test(html(h(Button, null, 'Default'))), 'default variant is secondary');
const loading = html(h(Button, { loading: true }, 'Working'));
ok(/aria-busy="true"/.test(loading) && /class="spinner"/.test(loading) && /is-loading/.test(loading), 'loading button is busy and spins');
ok(/btn--sm/.test(html(h(Button, { size: 'sm' }, 'x'))) && /btn--lg/.test(html(h(Button, { size: 'lg' }, 'x'))), 'sizes add their class');
const icb = html(h(IconButton, { icon: 'share', label: 'Share' }));
ok(/aria-label="Share"/.test(icb) && /title="Share"/.test(icb) && /btn--icon/.test(icb), 'icon button carries its label and title');
const ext = html(h(ButtonLink, { href: 'https://example.com', variant: 'plain' }, 'Out'));
ok(/^<a /.test(ext) && /btn btn--plain/.test(ext), 'external button link is a plain anchor');

console.log('fields');
const field = html(h(Field, { label: 'Email', htmlFor: 'e', error: 'Required' }, h(Input, { id: 'e' })));
ok(/class="field field--error"/.test(field) && /role="alert"/.test(field) && /for="e"/.test(field), 'field error state, alert and label');
ok(/class="input"/.test(html(h(Input, null))), 'input uses .input');
ok(/type="checkbox"/.test(html(h(Checkbox, { label: 'Include' }))), 'checkbox renders a real checkbox');

console.log('marks');
for (const tone of ['accent', 'positive', 'warning', 'critical', 'supports', 'contradicts'] as const) {
  ok(new RegExp(`badge badge--${tone}`).test(html(h(Badge, { tone }, tone))), `badge tone ${tone}`);
}
ok(/<kbd class="kbd">⌘K<\/kbd>/.test(html(h(Kbd, null, '⌘K'))), 'kbd');
const chip = html(h(Chip, { pressed: true, count: 11 }, 'Market'));
ok(/aria-pressed="true"/.test(chip) && /chip__count">11/.test(chip), 'toggle chip is pressed and shows its count');
const spin = html(h(Spinner, { label: 'Loading' }));
ok(/role="status"/.test(spin) && (spin.match(/<line /g) ?? []).length === 8, 'labelled spinner is a status with 8 ticks');
const prog = html(h(Progress, { value: 62, label: 'Run' }));
ok(/role="progressbar"/.test(prog) && /aria-valuenow="62"/.test(prog), 'progress reports its value');
ok(/progress--indeterminate/.test(html(h(Progress, { label: 'Wait' }))), 'progress without a value is indeterminate');
ok(/empty__title">Nothing yet/.test(html(h(Empty, { title: 'Nothing yet' }))), 'empty state title');

console.log('data');
const tally = html(h(Tally, { supports: 78, contradicts: 36, neutral: 105 }));
ok(/role="img"[^>]*aria-label="78 supporting, 36 contradicting, 105 neutral"/.test(tally), 'tally names its counts for screen readers');
ok(/<dd>78<\/dd>/.test(tally) && /<dd>105<\/dd>/.test(tally), 'tally prints the numbers beside the bar');
ok(/tally__seg--supports" style="flex-grow:78"/.test(tally), 'tally segments are proportional');
ok(/aria-label="8 supporting, 2 contradicting"/.test(html(h(InlineTally, { supports: 8, contradicts: 2 }))), 'inline tally label');
for (const d of ['supports', 'contradicts', 'neutral'] as const) {
  const out = html(h(Dir, { direction: d }));
  ok(new RegExp(`dir dir--${d}`).test(out) && /<svg/.test(out) && /(Supports|Contradicts|Neutral)/.test(out), `direction ${d} has a glyph and a word`);
}
const meter = html(h(Meter, { label: 'leaning' }));
ok((meter.match(/class="on"/g) ?? []).length === 3 && /Leaning/.test(meter), 'meter: leaning lights 3 of 4 and prints the word');
ok(html(h(Meter, { label: null })) === '', 'meter without a label renders nothing');
ok(/stat__figure">3,570/.test(html(h(Stat, { figure: 3570, label: 'Evidence' }))), 'stat formats thousands');
ok(/role="img"[^>]*aria-label="Trend"/.test(html(h(Spark, { values: [1, 3, 2], label: 'Trend' }))), 'sparkline is labelled');
ok(html(h(Spark, { values: [1], label: 'x' })) === '', 'sparkline needs two points');

console.log('interactive');
const seg = html(h(Segmented, { label: 'View', value: 'b', onChange: noop, items: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }));
ok(/role="group"[^>]*aria-label="View"/.test(seg) && /aria-pressed="false">A/.test(seg) && /aria-pressed="true">B/.test(seg), 'segmented control marks the chosen segment');
const sw = html(h(Switch, { checked: true, onChange: noop, label: 'Web' }));
ok(/role="switch"/.test(sw) && /aria-checked="true"/.test(sw) && /aria-label="Web"/.test(sw), 'switch role, state and label');
const mb = html(h(MenuButton, { label: 'Sort', trigger: 'Sort', entries: [{ id: 'a', label: 'Date' }] }));
ok(/aria-haspopup="menu"/.test(mb) && /aria-expanded="false"/.test(mb) && !/role="menu"/.test(mb), 'menu button starts closed');
const insp = html(h(Inspector, { open: false, onClose: noop, kind: 'Claim', code: '3.3' }, 'body'));
ok(/aria-hidden="true"/.test(insp) && /inert/.test(insp) && !/data-open/.test(insp), 'a closed inspector is hidden and inert');
const inspOpen = html(h(Inspector, { open: true, onClose: noop, kind: 'Claim', code: '3.3' }, 'body'));
ok(/data-open/.test(inspOpen) && /aria-label="Close inspector"/.test(inspOpen), 'an open inspector shows and can close');

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
