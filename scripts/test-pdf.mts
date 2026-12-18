// Renders small PDFs from fixtures and reads them back: the house font
// everywhere, no text lost, long tables continued instead of overprinted.
// No DB, no network. Run: npx -y tsx scripts/test-pdf.mts
import assert from 'node:assert/strict';
import { extractText, getDocumentProxy } from 'unpdf';
import { renderCostDeckPdf } from '../lib/pdf/costs-deck';
import type { CostDeck } from '../lib/costs-deck';

let pass = 0; let fail = 0;
async function check(name: string, fn: () => void | Promise<void>) { try { await fn(); pass += 1; console.log(`  ok  ${name}`); } catch (e) { fail += 1; console.error(`FAIL  ${name}\n      ${(e as Error).message}`); } }

const rows = Array.from({ length: 40 }, (_, i) => [`row-${i + 1}`, 'a cell with a fairly long sentence in it that wraps onto a second line of its column', `$${i}.00`]);
const deck = { generatedOn: '2026-12-18', slides: [
  { kind: 'title', kicker: 'Cost report', title: 'A title', subtitle: 'A subtitle', bigStat: { n: '42', l: 'things' }, date: '2026-12-18' },
  { kind: 'table', kicker: 'Jobs', title: 'A long table', heads: ['Job', 'What it does', 'Cost'], rows, note: 'The note.', takeaway: 'The takeaway.' },
  { kind: 'table', kicker: 'Short', title: 'A short table', heads: ['A', 'B'], rows: [['one', 'two']], takeaway: 'Short takeaway.' },
  { kind: 'bullets', kicker: 'Points', title: 'Some points', bullets: [{ lead: 'Lead', text: 'the text' }, { lead: 'Linked', text: 'more', href: 'https://a.example' }] },
  { kind: 'divider', kicker: 'Part 2', title: 'A divider', subtitle: 'Below it' },
] } as unknown as CostDeck;

const buf = await renderCostDeckPdf(deck, { footerLabel: 'Cost report · Halftone' });
const raw = buf.toString('latin1');
const { text: pages } = await extractText(await getDocumentProxy(new Uint8Array(buf)), { mergePages: false });
const all = pages.join('\n');

await check('every page sets its words in the house font, never the fallback', () => {
  assert.match(raw, /SchibstedGrotesk/);
  assert.doesNotMatch(raw, /\/BaseFont \/Helvetica/);
});
await check('a 40-row table continues over several slides and keeps every row, in order, once', () => {
  const table = pages.filter((p) => p.includes('A long table'));
  assert.ok(table.length >= 3, `${table.length} slides`);
  assert.deepEqual([...table.join('\n').matchAll(/row-(\d+)\b/g)].map((m) => Number(m[1])), rows.map((_, i) => i + 1));
  assert.ok(table[0].includes(`Jobs, 1 of ${table.length}`));
});
await check('the note and the takeaway appear once, on the last of them', () => {
  assert.equal(all.split('The takeaway.').length, 2);
  const table = pages.filter((p) => p.includes('A long table'));
  assert.ok(table[table.length - 1].includes('The takeaway.') && table[table.length - 1].includes('The note.'));
});
await check('a short table stays on one slide with its plain label', () => {
  const short = pages.filter((p) => p.includes('A short table'));
  assert.equal(short.length, 1);
  assert.ok(!short[0].includes('1 of'));
});
await check('no blank pages, dates in words, no capitals added by the layout', () => {
  assert.ok(pages.every((p) => p.trim().length > 10));
  assert.ok(pages[0].includes('Dec 18, 2026') && !pages[0].includes('2026-12-18'));
  assert.ok(all.includes('Takeaway') && !all.includes('TAKEAWAY'));
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
