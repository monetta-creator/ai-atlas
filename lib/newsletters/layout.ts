// PLAIN-NODE LOADABLE: the shared email look for short newsletters. Tables
// and inline styles only, because Outlook on Windows renders with Word and
// most clients drop <style>. Every issue carries its full content: the Atlas
// itself may be blocked on a work network, so a link to it is never the only
// way to read something.

import { UNSUBSCRIBE_SLOT } from './types.ts';

export interface MailBullet { label: string; text: string }
export interface MailLink { label: string; href: string }
export interface MailItem {
  headline: string;
  bullets: MailBullet[];
  links: MailLink[];
  tags?: string[];
}
export interface MailIssue {
  name: string;       // 'Preprint'
  dateline: string;   // 'Friday, December 18. Five AI papers in two minutes.'
  items: MailItem[];
  more?: { title: string; links: MailLink[] };
  closing?: MailLink | null;
}

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;";
const INK = '#1d1d1f'; const DIM = '#515158'; const BLUE = '#0066cc'; const BAND = '#0062c4'; const LINE = '#dcdce0';

export function esc(s: string): string {
  return (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Only web links survive into an email.
export function safeHref(href: string | null | undefined): string | null {
  return href && /^https?:\/\/[^\s"'<>]+$/i.test(href) ? href : null;
}

const row = (style: string, inner: string) => `<tr><td style="${FONT}${style}">${inner}</td></tr>`;
const link = (l: MailLink, style = '') => {
  const href = safeHref(l.href);
  return href ? `<a href="${esc(href)}" style="color:${BLUE};${style}">${esc(l.label)}</a>` : '';
};

function itemHtml(it: MailItem): string {
  const bullets = it.bullets.filter((b) => b.text.trim()).map((b) =>
    `<tr><td width="18" valign="top" style="${FONT}font-size:16px;line-height:24px;color:${INK};padding:0 0 8px;">&bull;</td>` +
    `<td valign="top" style="${FONT}font-size:16px;line-height:24px;color:${INK};padding:0 0 8px;"><b>${esc(b.label)}:</b> ${esc(b.text)}</td></tr>`).join('');
  const links = it.links.map((l) => link(l)).filter(Boolean).join(' &nbsp;&nbsp; ');
  return [
    row(`padding:26px 24px 10px;font-size:22px;line-height:27px;font-weight:bold;color:${INK};`, esc(it.headline)),
    `<tr><td style="padding:0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${bullets}</table></td></tr>`,
    links ? row(`padding:4px 24px 0;font-size:16px;line-height:24px;color:${INK};`, `<b>Go deeper:</b> ${links}`) : '',
    it.tags?.length ? row(`padding:4px 24px 0;font-size:14px;line-height:20px;color:${DIM};`, esc(it.tags.join(' · '))) : '',
    `<tr><td style="padding:22px 24px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="${LINE}" style="height:1px;line-height:1px;font-size:1px;background:${LINE};">&nbsp;</td></tr></table></td></tr>`,
  ].join('');
}

export function renderMailHtml(issue: MailIssue): string {
  const more = issue.more?.links.map((l) => link(l)).filter(Boolean) ?? [];
  const preview = issue.items.slice(0, 3).map((i) => i.headline).join(' · ');
  const closing = issue.closing ? link(issue.closing) : '';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(issue.name)}</title></head>
<body style="margin:0;padding:0;background:#f5f5f7;">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#f5f5f7;">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f5f7" style="background:#f5f5f7;"><tr><td align="center" style="padding:0;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;">
<tr><td bgcolor="${BAND}" style="${FONT}background:${BAND};padding:26px 24px 4px;font-size:34px;line-height:38px;font-weight:bold;color:#ffffff;">${esc(issue.name)}</td></tr>
<tr><td bgcolor="${BAND}" style="${FONT}background:${BAND};padding:0 24px 24px;font-size:16px;line-height:24px;color:#ffffff;">${esc(issue.dateline)}</td></tr>
${issue.items.map(itemHtml).join('\n')}
${more.length ? row(`padding:26px 24px 8px;font-size:18px;line-height:24px;font-weight:bold;color:${INK};`, esc(issue.more!.title)) + more.map((m) => row(`padding:0 24px 10px;font-size:16px;line-height:23px;color:${INK};`, m)).join('') : ''}
${closing ? row(`padding:18px 24px 0;font-size:16px;line-height:24px;color:${INK};`, closing) : ''}
${footerRow()}
</table></td></tr></table></body></html>`;
}

const FOOTER_TEXT = 'You get this because the maintainer of The AI Atlas added you.';

function footerRow(): string {
  return row(`padding:24px 24px 32px;font-size:13px;line-height:19px;color:${DIM};`,
    `${FOOTER_TEXT} <a href="${UNSUBSCRIBE_SLOT}" style="color:${DIM};">Unsubscribe</a>`);
}

// The same footer for a renderer with its own layout (Savant).
export function footerBlock(): string {
  return `<p style="${FONT}font-size:12px;line-height:18px;color:${DIM};margin:16px 0 0">${FOOTER_TEXT} <a href="${UNSUBSCRIBE_SLOT}" style="color:${DIM}">Unsubscribe</a></p>`;
}
export const footerText = () => `${FOOTER_TEXT}\nUnsubscribe: ${UNSUBSCRIBE_SLOT}`;

export function renderMailText(issue: MailIssue): string {
  const out: string[] = [issue.name, issue.dateline, ''];
  for (const it of issue.items) {
    out.push(it.headline);
    for (const b of it.bullets) if (b.text.trim()) out.push(`- ${b.label}: ${b.text}`);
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
