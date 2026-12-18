// The name and the one-liner, in a tiny module anything can import. The site
// was The AI Atlas until 2026-12-18. Identifiers nobody sees (cookies, the
// X-Atlas-Key header, tables, tool names, the account key salt) keep the old
// word: renaming them signs people out or breaks an importer.

export const BRAND_NAME = 'Halftone';
export const ONE_LINER = 'Halftone reads the day\u2019s AI research and news, and shows you the picture.';

// Reports and links saved under the old name still carry it.
export const isBrandName = (s: string | null | undefined) => s === BRAND_NAME || s === 'The AI Atlas';
export const isDefaultReportTitle = (title: string) => /^(?:Halftone|AI Atlas) Report\b/.test(title) || title.startsWith('AI Atlas');

// Reports, theses, summaries and chats written before the rename say "the
// Atlas". Their rows stay as they were written; the read layer swaps the name
// on the way out. Other companies' products (Huawei's Atlas 960, MongoDB
// Atlas, SWE-Atlas) are never touched: only "the Atlas" without a model
// number, or the bare word in front of one of our own nouns.
const NOUN = '(?:[Pp]osition|paper|stance|debate|finding|framework|figure|database|corpus|map|record|signal|claim|question|thread|entry)';
const RENAMES: [RegExp, string][] = [
  [new RegExp(`\\b([Tt]he) (?:AI )?Atlas(?= ${NOUN}\\b)`, 'g'), `$1 ${BRAND_NAME}`],
  [/\b[Tt]he (?:AI )?Atlas\b(?!-| (?:\d|A\d|Super|Reasoning|Agent Engine))/g, BRAND_NAME],
  [new RegExp(`(?<![\\w-]|(?:AlphaGenome|MongoDB|Akto|Huawei's|MCP|SWE|Benchmark) )(?:AI )?Atlas(?= (?:${NOUN}s?|evidence|research|tracks?)\\b)`, 'g'), BRAND_NAME],
];
export const currentName = (text: string): string =>
  text.includes('Atlas') ? RENAMES.reduce((t, [find, name]) => t.replace(find, name), text) : text;

// The same for every string inside a row (a JSON pack, a narrative).
export function withCurrentName<T>(value: T): T {
  if (typeof value === 'string') return currentName(value) as T;
  if (Array.isArray(value)) return value.map(withCurrentName) as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withCurrentName(v)])) as T;
  }
  return value;
}
