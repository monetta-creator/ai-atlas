// The morning brief's email leg: a plain fetch to Resend, no SDK. Pure aside
// from the network calls (no lib/db import anywhere in this file), so
// renderBriefHtml loads under plain-Node type stripping for the test script.

import { dateLabel } from '../format.ts';
import type { AgentBrief, AgentFinding, AgentPrefs, BriefMemo } from './types';
import { sendEmail } from '../email/resend.ts';
import { button, esc, heading, link, list, systemMail, text } from '../email/system.ts';

const DEFAULT_BASE = 'https://ai-atlas-pi.vercel.app';

export function isEmailConfigured(prefs: AgentPrefs): boolean {
  const to = process.env.AGENT_EMAIL_TO || prefs?.email_to || '';
  return Boolean(process.env.RESEND_API_KEY && to.trim());
}

function ageLabel(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const days = Math.floor((Date.now() - t) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'today';
  if (days === 1) return '1 day';
  return `${days} days`;
}

const SEVERITY: Record<string, { word: string; color: string }> = {
  high: { word: 'Urgent', color: '#b3261e' }, warn: { word: 'Warning', color: '#8a5300' }, info: { word: 'Note', color: '#424245' },
};

export function renderBriefHtml(day: string, memo: BriefMemo, findings: AgentFinding[]): string {
  const base = process.env.APP_BASE_URL || DEFAULT_BASE;
  const open = findings.slice(0, 25).map((f) => {
    const s = SEVERITY[f.severity] ?? SEVERITY.info;
    const age = ageLabel(f.last_seen);
    return `<b style="color:${s.color};">${s.word}.</b> ${link(f.href ? `${base}${f.href}` : base, esc(f.title))}${age ? ` <span style="color:#6e6e73;">${esc(age)}</span>` : ''}`;
  });
  const proposals = (memo.proposals ?? []).map((p) => esc(p.text));
  const willDo = (memo.willDo ?? []).map((p) => esc(p.text));
  return systemMail({
    title: esc(memo.headline),
    intro: `Halftone Agent, ${esc(dateLabel(day) ?? day)}`,
    body: [
      ...(memo.sections ?? []).map((s) => heading(esc(s.title)) + text(esc(s.body))),
      proposals.length ? heading('Needs your tap') + list(proposals) : '',
      willDo.length ? heading('On its own, next time it runs') + list(willDo) : '',
      heading('Open findings'), open.length ? list(open) : text('Nothing open.'),
      button(`${base}/agent`, 'Open the Agent'),
    ].join(''),
    footer: 'You get this because you run Halftone.',
  });
}

// Delegates to the shared sender (lib/email/resend.ts); kept as a named
// export so the runner and the resend-on-demand action read the same.
export async function sendBriefEmail(opts: { to: string; subject: string; html: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  return sendEmail({ ...opts, from: process.env.AGENT_EMAIL_FROM || 'Halftone Agent <onboarding@resend.dev>' });
}

// Referenced by callers that want the brief's subject line consistent
// everywhere (the runner, and any future resend-on-demand action).
export function briefSubject(brief: Pick<AgentBrief, 'memo'>): string {
  return `Halftone · ${brief.memo.headline || 'Daily brief'}`;
}
