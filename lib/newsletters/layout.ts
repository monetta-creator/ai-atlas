// PLAIN-NODE LOADABLE: the shared email look for Preprint and the Daily
// Edition. Tables and inline styles, because Outlook on Windows renders with
// Word; the one <style> block only adjusts sizes on a phone, and nothing
// depends on it. The picture travels inside the message (cid:). Every issue
// carries its full content: the site itself may be blocked on a work network,
// so a link to it is never the only way to read something.

import { BRAND_NAME } from '../brand.ts';
import { UNSUBSCRIBE_SLOT, type MailImage } from './types.ts';

export interface MailPoint {
  label: string;
  text: string;
  as?: 'lead' | 'figures'; // lead: larger, unlabelled; figures: a tinted block
}
export interface MailLink { label: string; href: string; source?: string }
export interface MailItem { headline: string; points: MailPoint[]; links: MailLink[]; tags?: string[] }
export interface MailIssue {
  theme: 'blue' | 'yellow';
  name: string;       // 'Preprint'
  dateline: string;   // 'Friday, December 18'
  strap: string;      // the line under the date
  picture?: { image: MailImage; alt: string } | null;
  marker?: boolean;   // a yellow dot above each item, as in Preprint's picture
  items: MailItem[];
  more?: { title: string; links: MailLink[] };
  closing?: MailLink | null;
}

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const INK = '#1d1d1f'; const BODY = '#424245'; const DIM = '#6e6e73'; const WELL = '#f5f5f7';
const THEMES = {
  blue: { band: '#0b4fd6', onBand: '#ffffff', chip: '#eaf1fd', onChip: '#0b4fd6', tint: '#eaf1fd' },
  yellow: { band: '#ffcf24', onBand: INK, chip: '#f0f0f3', onChip: INK, tint: '#fff5d1' },
} as const;
type Theme = (typeof THEMES)[keyof typeof THEMES];

export function esc(s: string): string {
  return (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Only web links survive into an email.
export function safeHref(href: string | null | undefined): string | null {
  return href && /^https?:\/\/[^\s"'<>]+$/i.test(href) ? href : null;
}

const row = (style: string, inner: string, cls = '') => `<tr><td${cls ? ` class="${cls}"` : ''} style="${FONT}${style}">${inner}</td></tr>`;
const table = (inner: string, attrs = 'width="100%"', style = '') =>
  `<table role="presentation" ${attrs} cellpadding="0" cellspacing="0" border="0"${style ? ` style="${style}"` : ''}>${inner}</table>`;
const anchor = (href: string, label: string, style: string) => `<a href="${esc(href)}" style="text-decoration:none;${style}">${label}</a>`;

// Money, percentages, counts and multiples, so the eye lands on them. A bare year is not a figure.
const boldFigures = (html: string) =>
  html.replace(/(?<![\w&#.,])[-+]?\$?\d+(?:,\d{3})*(?:\.\d+)?(?:%|x\b)?(?:\s(?:trillion|billion|million|basis points|percent)\b)?/g, (m) => (/^(?:19|20)\d\d$/.test(m) ? m : `<b style="color:${INK};">${m}</b>`));

function chips(links: MailLink[], t: Theme): string {
  const cells = links.flatMap((l) => {
    const href = safeHref(l.href);
    return href ? [`<td bgcolor="${t.chip}" style="${FONT}background:${t.chip};border-radius:8px;padding:7px 13px;font-size:14px;line-height:18px;font-weight:600;">${anchor(href, esc(l.label), `color:${t.onChip};`)}</td>`] : [];
  });
  return cells.length ? `<tr><td style="padding:6px 0 0;">${table(`<tr>${cells.join('<td width="8" style="width:8px;font-size:1px;">&nbsp;</td>')}</tr>`, '')}</td></tr>` : '';
}

function itemHtml(it: MailItem, first: boolean, issue: MailIssue, t: Theme): string {
  const href = it.links.map((l) => safeHref(l.href)).find(Boolean);
  const size = first ? 'font-size:28px;line-height:33px;' : 'font-size:22px;line-height:28px;';
  const points = it.points.filter((p) => p.text.trim()).map((p) => {
    if (p.as === 'lead') return row(`padding:0 0 12px;font-size:18px;line-height:27px;color:${INK};`, esc(p.text));
    if (p.as === 'figures') {
      return `<tr><td style="padding:4px 0 12px;">${table(row(`background:${t.tint};border-radius:10px;padding:14px 18px;font-size:16px;line-height:25px;color:${BODY};`, boldFigures(esc(p.text))), `width="100%" bgcolor="${t.tint}"`, `background:${t.tint};border-radius:10px;`)}</td></tr>`;
    }
    return row(`padding:0 0 10px;font-size:16px;line-height:25px;color:${BODY};`, `<b style="color:${INK};">${esc(p.label)}:</b> ${esc(p.text)}`);
  });
  return [
    issue.marker ? row(`padding:${first ? 36 : 44}px 0 6px;font-size:19px;line-height:19px;color:${THEMES.yellow.band};`, '<span aria-hidden="true">&#9679;</span>') : '',
    row(`padding:${issue.marker ? 0 : first ? 36 : 44}px 0 ${first ? 12 : 10}px;${size}font-weight:700;letter-spacing:-0.02em;text-wrap:balance;color:${INK};`,
      href ? anchor(href, esc(it.headline), `color:${INK};`) : esc(it.headline), first ? 'h1' : 'h2'),
    ...points,
    chips(it.links, t),
    it.tags?.length ? row(`padding:12px 0 0;font-size:14px;line-height:20px;color:${DIM};`, esc(it.tags.join(', '))) : '',
  ].join('');
}

function moreHtml(more: NonNullable<MailIssue['more']>): string {
  const rows = more.links.flatMap((l) => {
    const href = safeHref(l.href);
    return href ? [row(`padding:0 0 16px;font-size:16px;line-height:23px;color:${INK};`,
      anchor(href, `<span style="color:${INK};">${esc(l.label)}</span>${l.source ? `<br><span style="font-size:14px;line-height:20px;color:${DIM};">${esc(l.source)}</span>` : ''}`, `color:${INK};`))] : [];
  });
  if (!rows.length) return '';
  const inner = row(`padding:0 0 16px;font-size:20px;line-height:26px;font-weight:700;letter-spacing:-0.01em;color:${INK};`, esc(more.title)) + rows.join('');
  return `<tr><td style="padding:52px 0 0;">${table(`<tr><td class="well" style="background:${WELL};border-radius:14px;padding:26px 28px 12px;">${table(inner)}</td></tr>`, `width="100%" bgcolor="${WELL}"`, `background:${WELL};border-radius:14px;`)}</td></tr>`;
}

function mastheadHtml(issue: MailIssue, t: Theme): string {
  if (issue.picture) {
    // The alt text is styled, so a client that hides the picture shows the name on its colour.
    return `<tr><td bgcolor="${t.band}" style="${FONT}background:${t.band};border-radius:14px;font-size:30px;line-height:0;font-weight:700;color:${t.onBand};">` +
      `<img src="cid:${issue.picture.image.cid}" width="600" alt="${esc(issue.picture.alt)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:14px;line-height:38px;color:${t.onBand};"></td></tr>`;
  }
  return `<tr><td bgcolor="${t.band}" style="${FONT}background:${t.band};border-radius:14px;padding:88px 24px 20px;font-size:52px;line-height:56px;font-weight:700;letter-spacing:-0.035em;color:${t.onBand};">${esc(issue.name)}</td></tr>`;
}

export function renderMailHtml(issue: MailIssue): string {
  const t = THEMES[issue.theme];
  const preview = (issue.items.length > 1 ? issue.items.slice(1, 4) : issue.items).map((i) => i.headline).join('. ');
  const closing = safeHref(issue.closing?.href);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(issue.name)}</title>
<style>@media (max-width:480px){.h1{font-size:25px!important;line-height:30px!important}.h2{font-size:21px!important;line-height:26px!important}.well{padding-left:20px!important;padding-right:20px!important}}</style></head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#ffffff;">${esc(preview)}</div>
${table(`<tr><td align="center" style="padding:16px 16px 40px;">
${table([
    mastheadHtml(issue, t),
    row(`padding:20px 0 2px;font-size:16px;line-height:24px;font-weight:700;color:${INK};`, esc(issue.dateline)),
    row(`padding:0;font-size:16px;line-height:24px;color:${BODY};`, esc(issue.strap)),
    ...issue.items.map((it, i) => itemHtml(it, i === 0, issue, t)),
    issue.more ? moreHtml(issue.more) : '',
    closing ? `<tr><td style="padding:40px 0 0;">${table(`<tr><td bgcolor="${t.band}" style="${FONT}background:${t.band};border-radius:10px;padding:12px 20px;font-size:16px;line-height:20px;font-weight:600;">${anchor(closing, esc(issue.closing!.label), `color:${t.onBand};`)}</td></tr>`, '')}</td></tr>` : '',
    row(`padding:40px 0 0;font-size:13px;line-height:20px;color:${DIM};`, footerHtml()),
  ].join('\n'), 'width="600" align="center"', 'width:100%;max-width:600px;text-align:left;')}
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
  for (const it of issue.items) {
    out.push(it.headline);
    for (const p of it.points) if (p.text.trim()) out.push(`- ${p.label}: ${p.text}`);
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
  if (issue.closing && safeHref(issue.closing.href)) out.push(`${issue.closing.label}: ${issue.closing.href}`, '');
  out.push(footerText());
  return out.join('\n');
}

// 'Friday, December 18' for a YYYY-MM-DD day, the same on every server.
export function longDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}
