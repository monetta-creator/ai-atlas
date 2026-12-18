// Writes the latest Preprint, Daily Edition and Savant emails to HTML files you can
// open, with the picture inlined. Reads the database; sends nothing.
//
//   npx -y tsx scripts/render-newsletter.mts [out-dir]     default private/mail
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const { latestMail } = await import('../lib/newsletters/registry');
const { DEFAULT_ORIGIN } = await import('../lib/newsletters/core');

const out = process.argv[2] ?? 'private/mail';
mkdirSync(out, { recursive: true });
for (const key of ['preprint', 'edition', 'savant'] as const) {
  const mail = await latestMail(key, DEFAULT_ORIGIN);
  if (!mail) { console.log(`${key}: nothing published`); continue; }
  const html = (mail.images ?? []).reduce((h, i) => h.replaceAll(`cid:${i.cid}`, `data:${i.type};base64,${i.base64}`), mail.html);
  writeFileSync(`${out}/${key}.html`, html);
  writeFileSync(`${out}/${key}.txt`, mail.text);
  const kb = (n: number) => `${Math.round(n / 1024)} KB`;
  console.log(`${key} ${mail.issueKey}: ${mail.subject}\n  html ${kb(mail.html.length)}, picture ${kb((mail.images ?? []).reduce((n, i) => n + i.base64.length, 0))}`);
}
process.exit(0);
