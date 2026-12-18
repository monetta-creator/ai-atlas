// PLAIN-NODE LOADABLE: the plain emails Halftone sends about itself (an access
// key, an access request, the Agent's brief, a Savant issue from before
// December 2026), in the newsletters' look without a picture: the name on its
// colour, then plain type on white. Tables and inline styles for Outlook.

import { BRAND_NAME } from '../brand.ts';
import { BLUE } from '../newsletters/art.ts';
import { esc } from '../newsletters/layout.ts';

export { esc };
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const INK = '#1d1d1f'; const BODY = '#424245'; const DIM = '#6e6e73';

const line = (pad: string, style: string, html: string) =>
  `<tr><td style="padding:${pad};${FONT}${style}mso-line-height-rule:exactly;">${html}</td></tr>`;

// Every html argument below is already escaped or built from these helpers.
export const heading = (html: string) => line('28px 22px 0', `font-size:18px;line-height:25px;font-weight:700;color:${INK};`, html);
export const text = (html: string) => line('8px 22px 0', `font-size:16px;line-height:25px;color:${BODY};`, html);
export const small = (html: string) => line('14px 22px 0', `font-size:14px;line-height:21px;color:${DIM};`, html);
export const fact = (label: string, html: string) => line('14px 22px 0', `font-size:16px;line-height:25px;color:${BODY};word-break:break-word;`, `<b style="color:${INK};">${esc(label)}</b><br>${html}`);
export const list = (items: string[], ordered = false) => {
  const tag = ordered ? 'ol' : 'ul';
  return line('8px 22px 0', `font-size:16px;line-height:25px;color:${BODY};`, `<${tag} style="margin:0;padding-left:22px;">${items.map((i) => `<li style="margin:0 0 8px;">${i}</li>`).join('')}</${tag}>`);
};
export const link = (href: string, html: string, color = INK) => `<a href="${esc(href)}" style="color:${color};text-decoration:underline;">${html}</a>`;
export const button = (href: string, label: string, color: string = BLUE) =>
  `<tr><td style="padding:24px 22px 4px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${color}" style="${FONT}background:${color};padding:13px 22px;font-size:15px;line-height:20px;font-weight:700;"><a href="${esc(href)}" style="color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table></td></tr>`;

export function systemMail(m: { title: string; intro?: string; body: string; footer: string; name?: string; color?: string }): string {
  const color = m.color ?? BLUE;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${m.title}</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">
<table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;text-align:left;">
<tr><td bgcolor="${color}" style="${FONT}background:${color};padding:22px;font-size:26px;line-height:30px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;">${esc(m.name ?? BRAND_NAME)}</td></tr>
${m.intro ? line('18px 22px 0', `font-size:13px;line-height:20px;color:${DIM};`, m.intro) : ''}
${line('22px 22px 0', `font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.02em;color:${INK};`, m.title)}
${m.body}
${line('40px 22px 48px', `font-size:13px;line-height:20px;color:${DIM};`, m.footer)}
</table></td></tr></table></body></html>`;
}
