// PLAIN-NODE LOADABLE: the shared email look for Preprint and the Daily
// Edition. Tables and inline styles, because Outlook on Windows renders with
// Word; the one <style> block only adjusts sizes on a phone, and nothing
// depends on it. The picture travels inside the message (cid:). Every issue
// carries its full content: the site itself may be blocked on a work network,
// so a link to it is never the only way to read something.

import { BRAND_NAME } from '../brand.ts';
import type { Compare } from './compare-core.ts';
import { UNSUBSCRIBE_SLOT, type MailImage } from './types.ts';

export interface MailPoint {
  label: string;
  text: string;
  as?: 'lead' | 'note'; // lead: larger, unlabelled; note: a tinted block
}
export interface MailLink { label: string; href: string; source?: string }
export interface MailItem { headline: string; points: MailPoint[]; links: MailLink[]; tags?: string[]; compare?: Compare | null }
export interface MailIssue {
  theme: keyof typeof THEMES;
  name: string;       // 'Preprint'
  dateline: string;   // 'Friday, December 18'
  strap: string;      // 'Five AI papers in two minutes.'
  picture?: { image: MailImage; alt: string; caption: string } | null; // caption: what the picture shows, only beside it
  opening?: { headline: string; text: string } | null;                 // one title over the whole issue (Savant)
  standing?: { title: string; points: { text: string; link?: MailLink }[] } | null; // a few lines on where things stand, before the items
  items: MailItem[];
  more?: { title: string; links: MailLink[] };
  chart?: MailChart | null;                                             // rows of small pictures with a name and a count (the Frontier map)
  closing?: MailLink | null;
  also?: MailLink[];                                                    // quieter links under the closing button
}
// A chart built from rows: each row is a name, a strip picture and a count,
// in table cells, so the names are real text and stay beside their strip in
// every mail program. The strips travel inside the message like the picture.
export interface MailChart { title: string; intro: string; rows: { label: string; image: MailImage; count: number }[]; axis: string[]; key: string }

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const INK = '#1d1d1f'; const BODY = '#424245'; const DIM = '#6e6e73';
const THEMES = {
  blue: { band: '#0b4fd6', onBand: '#ffffff', link: '#0b4fd6', tint: '#eaf1fd', bar: '#0b4fd6' },
  yellow: { band: '#ffcf24', onBand: INK, link: INK, tint: '#fff5d1', bar: INK },
  red: { band: '#b3123f', onBand: '#ffffff', link: '#b3123f', tint: '#fdebef', bar: '#b3123f' },
} as const;
type Theme = (typeof THEMES)[keyof typeof THEMES];

export function esc(s: string): string {
  return (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Only web links survive into an email.
export function safeHref(href: string | null | undefined): string | null {
  return href && /^https?:\/\/[^\s"'<>]+$/i.test(href) ? href : null;
}

// Text sits 22px in from the picture's edge; a phone narrows that.
const cell = (pad: string, style: string, inner: string, cls = '') =>
  `<tr><td class="px" style="padding:${pad};"><div${cls ? ` class="${cls}"` : ''} style="${FONT}${style}mso-line-height-rule:exactly;">${inner}</div></td></tr>`;
const table = (inner: string, attrs = 'width="100%"', style = '') =>
  `<table role="presentation" ${attrs} cellpadding="0" cellspacing="0" border="0"${style ? ` style="${style}"` : ''}>${inner}</table>`;
const anchor = (href: string, label: string, style: string) => `<a href="${esc(href)}" style="${style}">${label}</a>`;

// Money, percentages, counts and multiples, so the eye lands on them. A bare year is not a figure.
const boldFigures = (html: string) =>
  html.replace(/(?<![\w&#.,])[-+]?\$?\d+(?:,\d{3})*(?:\.\d+)?(?:%|x\b)?(?:\s(?:trillion|billion|million|basis points|percent)\b)?/g, (m) => (/^(?:19|20)\d\d$/.test(m) ? m : `<b style="color:${INK};">${m}</b>`));

function linksHtml(links: MailLink[], t: Theme): string {
  const cells = links.flatMap((l) => {
    const href = safeHref(l.href);
    return href ? [anchor(href, esc(l.label), `color:${t.link};text-decoration:underline;`)] : [];
  });
  return cells.length ? cell('10px 22px 0', `font-size:14px;line-height:22px;font-weight:600;color:${INK};`, cells.join('&nbsp;&nbsp;&nbsp; ')) : '';
}

// Two bars on one 0 to 100 scale, as table cells, so they need no picture and
// show in every mail program. The numbers are set in type beside them.
function compareHtml(c: Compare, t: Theme): string {
  const bar = (s: Compare['a']) => {
    const w = Math.max(1, Math.round(s.value));
    const fill = `<td width="${w}%" bgcolor="${t.bar}" style="background:${t.bar};height:14px;line-height:14px;font-size:1px;">&nbsp;</td>`;
    const rest = w < 100 ? `<td width="${100 - w}%" bgcolor="${t.tint}" style="background:${t.tint};height:14px;line-height:14px;font-size:1px;">&nbsp;</td>` : '';
    return cell('0 22px 5px', `font-size:15px;line-height:26px;color:${BODY};`, `<b style="font-size:22px;letter-spacing:-0.02em;color:${INK};">${s.value}%</b>&nbsp; ${esc(s.label)}`) +
      `<tr><td class="px" style="padding:0 22px 12px;">${table(`<tr>${fill}${rest}</tr>`)}</td></tr>`;
  };
  return `<tr><td style="height:16px;line-height:16px;font-size:1px;">&nbsp;</td></tr>${bar(c.a)}${bar(c.b)}`;
}

function itemHtml(it: MailItem, big: boolean, first: boolean, t: Theme): string {
  const href = it.links.map((l) => safeHref(l.href)).find(Boolean);
  const size = big ? 'font-size:28px;line-height:33px;' : 'font-size:22px;line-height:28px;';
  const points = it.points.filter((p) => p.text.trim()).map((p) => {
    if (p.as === 'lead') return cell('10px 22px 0', `font-size:18px;line-height:27px;color:${INK};`, esc(p.text)) + (it.compare ? compareHtml(it.compare, t) : '');
    const label = p.label ? `<b style="color:${INK};">${esc(p.label)}</b> ` : '';
    if (p.as === 'note') {
      const figures = it.compare && !it.points.some((x) => x.as === 'lead') ? compareHtml(it.compare, t) : '';
      return `${figures}<tr><td class="px" style="padding:16px 22px 0;">${table(`<tr><td bgcolor="${t.tint}" style="background:${t.tint};padding:14px 18px 16px;"><div style="${FONT}font-size:16px;line-height:25px;color:${BODY};mso-line-height-rule:exactly;">${label}${boldFigures(esc(p.text))}</div></td></tr>`)}</td></tr>`;
    }
    return cell('12px 22px 0', `font-size:16px;line-height:25px;color:${BODY};`, `${label}${esc(p.text)}`);
  });
  return [
    cell(`${first ? 40 : 52}px 22px 0`, `${size}font-weight:700;letter-spacing:-0.02em;text-wrap:balance;color:${INK};`,
      href && big ? anchor(href, esc(it.headline), `color:${INK};text-decoration:none;`) : esc(it.headline), big ? 'h1' : 'h2'),
    ...points,
    it.tags?.length ? cell('14px 22px 0', `font-size:13px;line-height:20px;color:${DIM};`, esc(it.tags.join(', '))) : '',
    linksHtml(it.links, t),
  ].join('');
}

function alsoHtml(links: MailLink[], t: Theme): string {
  const cells = links.flatMap((l) => { const href = safeHref(l.href); return href ? [anchor(href, esc(l.label), `color:${t.link};text-decoration:underline;`)] : []; });
  return cells.length ? cell('16px 22px 0', `font-size:14px;line-height:22px;font-weight:600;color:${INK};`, cells.join('&nbsp;&nbsp;&nbsp; ')) : '';
}

function moreHtml(more: NonNullable<MailIssue['more']>): string {
  const rows = more.links.flatMap((l) => {
    const href = safeHref(l.href);
    const source = l.source ? `<br><span style="font-size:13px;line-height:20px;font-weight:400;color:${DIM};">${esc(l.source)}</span>` : '';
    return href ? [cell('12px 22px 0', `font-size:16px;line-height:24px;font-weight:600;color:${INK};`, anchor(href, esc(l.label), `color:${INK};text-decoration:underline;`) + source)] : [];
  });
  return rows.length ? cell('56px 22px 0', `font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.02em;color:${INK};`, esc(more.title)) + rows.join('') : '';
}

function standingHtml(st: NonNullable<MailIssue['standing']>, t: Theme): string {
  const rows = st.points.filter((p) => p.text.trim()).map((p) => {
    const href = safeHref(p.link?.href);
    const link = href ? ` ${anchor(href, esc(p.link!.label), `color:${t.link};text-decoration:underline;white-space:nowrap;`)}` : '';
    return `<tr><td style="${FONT}border-left:3px solid ${t.bar};padding:1px 0 1px 12px;font-size:15px;line-height:23px;color:${BODY};mso-line-height-rule:exactly;">${boldFigures(esc(p.text))}${link}</td></tr><tr><td style="height:10px;line-height:10px;font-size:1px;">&nbsp;</td></tr>`;
  });
  if (!rows.length) return '';
  return cell('28px 22px 0', `font-size:15px;line-height:22px;font-weight:700;color:${INK};`, esc(st.title)) +
    `<tr><td class="px" style="padding:10px 22px 0;">${table(rows.join(''))}</td></tr>`;
}

function chartHtml(c: MailChart, t: Theme): string {
  if (!c.rows.length) return '';
  const name = `${FONT}font-size:13px;line-height:17px;color:${INK};mso-line-height-rule:exactly;`;
  const rows = c.rows.map((r) =>
    `<tr><td width="140" valign="middle" style="${name}padding:2px 8px 2px 0;white-space:nowrap;">${esc(r.label)}</td>` +
    `<td valign="middle" style="padding:2px 0;"><img src="cid:${r.image.cid}" width="382" alt="" style="display:block;width:100%;max-width:382px;height:auto;border:0;"></td>` +
    `<td width="30" valign="middle" align="right" style="${name}color:${DIM};padding:2px 0 2px 6px;">${r.count}</td></tr>`);
  const axis = c.axis.length === 3
    ? `<tr><td></td><td style="padding-top:4px;">${table(`<tr>${c.axis.map((a, i) => `<td width="33%" align="${['left', 'center', 'right'][i]}" style="${FONT}font-size:12px;line-height:16px;color:${DIM};">${esc(a)}</td>`).join('')}</tr>`)}</td><td></td></tr>`
    : '';
  const dot = (color: string, size: number) => `<span style="color:${color};font-size:${size}px;line-height:16px;">&#9679;</span>`;
  const key = `${dot('#9ec3f0', 11)} ${dot('#4d92e3', 14)} ${dot(t.bar, 17)}&nbsp; ${esc(c.key)}`;
  return cell('56px 22px 0', `font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.02em;color:${INK};`, esc(c.title), 'h2') +
    cell('8px 22px 0', `font-size:16px;line-height:25px;color:${BODY};`, esc(c.intro)) +
    `<tr><td class="px" style="padding:16px 22px 0;">${table(rows.join('') + axis)}</td></tr>` +
    cell('12px 22px 0', `font-size:13px;line-height:20px;color:${DIM};`, key);
}

function mastheadHtml(issue: MailIssue, t: Theme): string {
  if (issue.picture) {
    // The alt text is styled, so a client that hides the picture shows the name on its colour.
    return `<tr><td bgcolor="${t.band}" style="${FONT}background:${t.band};font-size:34px;line-height:0;font-weight:700;color:${t.onBand};">` +
      `<img src="cid:${issue.picture.image.cid}" width="600" alt="${esc(issue.picture.alt)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;line-height:64px;color:${t.onBand};"></td></tr>` +
      cell('18px 22px 0', `font-size:16px;line-height:25px;color:${BODY};`, esc(issue.picture.caption));
  }
  return `<tr><td class="px" bgcolor="${t.band}" style="${FONT}background:${t.band};padding:96px 22px 22px;font-size:52px;line-height:56px;font-weight:700;letter-spacing:-0.035em;color:${t.onBand};">${esc(issue.name)}</td></tr>`;
}

export function renderMailHtml(issue: MailIssue): string {
  const t = THEMES[issue.theme];
  const preview = (issue.opening ? [issue.opening.text] : (issue.items.length > 1 ? issue.items.slice(1, 4) : issue.items).map((i) => i.headline)).join('. ');
  const closing = safeHref(issue.closing?.href);
  const body = [
    mastheadHtml(issue, t),
    cell(`${issue.picture ? 10 : 18}px 22px 0`, `font-size:13px;line-height:20px;color:${DIM};`, `<b style="color:${INK};">${esc(issue.dateline)}</b>&nbsp; ${esc(issue.strap)}`),
    issue.opening ? itemHtml({ headline: issue.opening.headline, points: [{ label: '', text: issue.opening.text, as: 'lead' }], links: issue.closing ? [issue.closing] : [] }, true, true, t).replace(linksHtml(issue.closing ? [issue.closing] : [], t), '') : '',
    issue.standing ? standingHtml(issue.standing, t) : '',
    ...issue.items.map((it, i) => itemHtml(it, i === 0 && !issue.opening, i === 0 && !issue.opening, t)),
    issue.more ? moreHtml(issue.more) : '',
    issue.chart ? chartHtml(issue.chart, t) : '',
    closing ? `<tr><td class="px" style="padding:44px 22px 0;">${table(`<tr><td bgcolor="${t.band}" style="${FONT}background:${t.band};padding:13px 22px;font-size:15px;line-height:20px;font-weight:700;">${anchor(closing, esc(issue.closing!.label), `color:${t.onBand};text-decoration:none;`)}</td></tr>`, '')}</td></tr>` : '',
    alsoHtml(issue.also ?? [], t),
    cell('44px 22px 48px', `font-size:13px;line-height:20px;color:${DIM};`, footerHtml()),
  ];
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(issue.name)}</title>
<style>@media (max-width:599px){.px{padding-left:16px!important;padding-right:16px!important}.h1{font-size:25px!important;line-height:30px!important}.h2{font-size:21px!important;line-height:26px!important}}</style></head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#ffffff;">${esc(preview)}</div>
${table(`<tr><td align="center">
${table(body.join('\n'), 'width="600" align="center"', 'width:100%;max-width:600px;text-align:left;')}
</td></tr>`)}</body></html>`;
}

const FOOTER_TEXT = `You get this because the maintainer of ${BRAND_NAME} added you.`;
const footerHtml = () => `${FOOTER_TEXT} <a href="${UNSUBSCRIBE_SLOT}" style="color:${DIM};">Unsubscribe</a>`;

// The same footer for a renderer with its own layout (Savant).
export function footerBlock(): string {
  return `<p style="${FONT}font-size:12px;line-height:18px;color:${DIM};margin:16px 0 0">${footerHtml()}</p>`;
}
export const footerText = () => `${FOOTER_TEXT}\nUnsubscribe: ${UNSUBSCRIBE_SLOT}`;

export function renderMailText(issue: MailIssue): string {
  const out: string[] = [issue.name, issue.dateline, issue.strap, ''];
  if (issue.opening) out.push(issue.opening.headline, issue.opening.text, '');
  if (issue.standing?.points.length) {
    out.push(issue.standing.title);
    for (const p of issue.standing.points) out.push(`- ${p.text}${p.link && safeHref(p.link.href) ? ` ${p.link.href}` : ''}`);
    out.push('');
  }
  for (const it of issue.items) {
    out.push(it.headline);
    for (const p of it.points) if (p.text.trim()) out.push(p.label ? `- ${p.label}: ${p.text}` : p.text);
    for (const l of it.links) if (safeHref(l.href)) out.push(`${l.label}: ${l.href}`);
    if (it.tags?.length) out.push(`Topics: ${it.tags.join(', ')}`);
    out.push('');
  }
  const more = issue.more?.links.filter((l) => safeHref(l.href)) ?? [];
  if (more.length) {
    out.push(issue.more!.title);
    for (const l of more) out.push(`- ${l.label}: ${l.href}`);
    out.push('');
  }
  if (issue.chart?.rows.length) out.push(issue.chart.title, ...issue.chart.rows.map((r) => `- ${r.label}: ${r.count}`), '');
  for (const l of [issue.closing, ...(issue.also ?? [])]) if (l && safeHref(l.href)) out.push(`${l.label}: ${l.href}`);
  if (issue.closing || issue.also?.length) out.push('');
  out.push(footerText());
  return out.join('\n');
}

// 'Friday, December 18' for a YYYY-MM-DD day, the same on every server.
export function longDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}
