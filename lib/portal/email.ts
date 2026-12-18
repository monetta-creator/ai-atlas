// The access-key emails, the pure half: no lib/db import anywhere in this
// file, so the renderers load under plain-Node type stripping for tests.
// The look is lib/email/system.ts; every interpolated field passes esc().
// Reader-facing copy says "access key" and "the maintainer", never a name or
// the employer.

import { button, esc, fact, link, small, systemMail, text } from '../email/system.ts';

export { esc };

export function accessRequestSubject(name: string): string {
  return `Halftone access request: ${name}`;
}

// To the maintainer: someone filled in the public request form. The console
// link lands on the access desk where the request is approved or declined.
export function renderAccessRequestHtml(input: { name: string; email: string; reason: string | null | undefined; userAgent: string | null | undefined; consoleUrl: string }): string {
  const none = (word: string) => `<span style="color:#6e6e73;">${word}</span>`;
  return systemMail({
    title: `${esc(input.name)} asked for an access key`,
    body: [
      fact('Email', link(`mailto:${input.email}`, esc(input.email))),
      fact('Reason', input.reason?.trim() ? esc(input.reason) : none('None given')),
      fact('Browser', input.userAgent?.trim() ? esc(input.userAgent) : none('Unknown')),
      button(input.consoleUrl, 'Review the Request'),
    ].join(''),
    footer: link(input.consoleUrl, esc(input.consoleUrl), '#6e6e73'),
  });
}

// To the person: their key was issued. The link carries the key once; the
// key itself is never stored in clear, so the email is the only copy.
export function renderKeyIssuedHtml(input: { name: string; link: string; expiresAt: string | Date; host: string }): string {
  // Accepts a bare host or a full origin; rendered as the bare host either way.
  const host = input.host.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const day = new Date(input.expiresAt);
  const expires = Number.isFinite(day.getTime())
    ? day.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : String(input.expiresAt);
  const code = (s: string) => `<code style="font-size:13px;">${s}</code>`;
  return systemMail({
    title: 'Your access key is ready',
    body: [
      text(`Hello ${esc(input.name)}. Open this link once in your browser and it signs you in on ${esc(host)}. Asking questions, Savant and the key-only datasets unlock from there.`),
      button(input.link, 'Open Halftone'),
      small(`If the button does not work, paste this address into your browser:<br>${link(input.link, `<span style="word-break:break-all;">${esc(input.link)}</span>`)}`),
      small(`The key works until ${esc(expires)}. Ask the maintainer to renew it then; your saved views are kept. Keep this email to yourself: the link is your key, and it is not stored anywhere else.`),
      small(`Scripts can send the same key as a header: ${code('Authorization: Bearer atlas_...')} or ${code('X-Atlas-Key')}.`),
    ].join(''),
    footer: `Sent by the maintainer of Halftone at ${link(`https://${host}`, esc(host), '#6e6e73')}`,
  });
}
