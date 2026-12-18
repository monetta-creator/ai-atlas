// PLAIN-NODE LOADABLE: when a story compares two percentages, the pair as two
// bars. A model names the two sides; this file decides whether the pair is
// real. Both numbers must be written in the story as percentages, so a bar can
// never show a figure the reader cannot find in the words beside it.

export interface Side { label: string; value: number }
export interface Compare { a: Side; b: Side }

const MAX_LABEL_WORDS = 4;
const MAX_LABEL_CHARS = 30;

// Every percentage in a text, as numbers: "39.2% to 61.1%" gives [39.2, 61.1].
export function percentsIn(text: string): number[] {
  return [...text.matchAll(/(?<![\d.])(\d{1,3}(?:\.\d+)?)\s?(?:%|percent\b)/g)].map((m) => Number(m[1])).filter((n) => n >= 0 && n <= 100);
}

// "15% to 77% of them" is a range, not two measurements. "From 44% to 68%" is
// a change, which is.
function isRange(text: string, a: number, b: number): boolean {
  const m = new RegExp(`(\\bfrom\\s+)?(?<![\\d.])${a}\\s?(?:%|percent)?\\s*(?:to|-|\u2013|and)\\s*${b}\\s?(?:%|percent)`, 'i').exec(text);
  return Boolean(m && !m[1]);
}

function cleanLabel(v: unknown): string | null {
  const s = String(v ?? '').replace(/\s*\u2014\s*/g, ', ').replace(/\s+/g, ' ').trim().replace(/[.:,;]+$/, '');
  if (!s || s.length > MAX_LABEL_CHARS || s.split(' ').length > MAX_LABEL_WORDS || /\d\s?%/.test(s)) return null;
  return s[0].toUpperCase() + s.slice(1);
}

export interface RawCompare { i?: number; a_label?: string; a_value?: number; b_label?: string; b_value?: number }

export function cleanCompare(raw: RawCompare | undefined, text: string): Compare | null {
  if (!raw) return null;
  const inText = percentsIn(text);
  const a = { label: cleanLabel(raw.a_label), value: Number(raw.a_value) };
  const b = { label: cleanLabel(raw.b_label), value: Number(raw.b_value) };
  if (!a.label || !b.label || a.label.toLowerCase() === b.label.toLowerCase()) return null;
  if (!inText.includes(a.value) || !inText.includes(b.value) || a.value === b.value) return null;
  if (isRange(text, a.value, b.value) || isRange(text, b.value, a.value)) return null;
  // The bars run in the order the sentence does.
  const pair = [{ label: a.label, value: a.value }, { label: b.label, value: b.value }]
    .sort((x, y) => inText.indexOf(x.value) - inText.indexOf(y.value));
  return { a: pair[0], b: pair[1] };
}

// Stored JSON is checked again on the way out.
export function asCompare(v: unknown): Compare | null {
  const c = v as Compare | null;
  const ok = (s: Side | undefined) => Boolean(s && typeof s.label === 'string' && s.label && typeof s.value === 'number' && s.value >= 0 && s.value <= 100);
  return c && ok(c.a) && ok(c.b) ? { a: { label: c.a.label, value: c.a.value }, b: { label: c.b.label, value: c.b.value } } : null;
}

export const COMPARE_SYSTEM = [
  'You read short news items. Some compare the SAME measure in two situations, both as percentages: before and after, with and without, one method against another.',
  'For each item that does, return its index, the two percentages exactly as written, and a label for each side.',
  'Only include an item when both numbers are percentages of the same thing. Skip an item with one percentage, with two unrelated ones, or with a range ("15% to 77% of them").',
  'Never use a threshold or error rate as a side: in "caught 67% of one kind at a 1% false-alarm rate, but only 22% of the other", the pair is 67 and 22.',
  'When an item has more than one such pair, return the one its main point rests on.',
  'Labels: one to four plain words that say what differs between the two sides ("Required" and "Optional", "Before" and "After a banner"), as a reader would understand with no other context. No numbers, never an em dash.',
  'Use only differences the item itself states; when it does not say what the second number is, leave the item out. Leaving an item out is normal.',
].join('\n');
