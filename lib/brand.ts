// The name and the one-liner, in a tiny module anything can import. The site
// was The AI Atlas until 2026-12-18. Identifiers nobody sees (cookies, the
// X-Atlas-Key header, tables, tool names, the account key salt) keep the old
// word: renaming them signs people out or breaks an importer.

export const BRAND_NAME = 'Halftone';
export const ONE_LINER = 'Halftone reads the day\u2019s AI research and news, and shows you the picture.';

// Reports and links saved under the old name still carry it.
export const isBrandName = (s: string | null | undefined) => s === BRAND_NAME || s === 'The AI Atlas';
export const isDefaultReportTitle = (title: string) => /^(?:Halftone|AI Atlas) Report\b/.test(title) || title.startsWith('AI Atlas');
