// The one Resend sender (a plain fetch, no SDK), shared by the agent's morning
// brief (lib/agent/email.ts) and the portal's access-request notices
// (lib/portal/email.ts). Without a verified sending domain Resend delivers
// only to the account owner's address, which is exactly who these notices go
// to; AGENT_EMAIL_FROM overrides the onboarding sender once a domain exists.
// Returns a result instead of throwing so callers can note and move on.
// Newsletters (lib/newsletters/send.ts) add a text part, List-Unsubscribe
// headers and an idempotency key: the provider drops a repeat of the same key,
// so retrying after a timeout cannot deliver the same email twice.

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  from?: string;
  text?: string;
  replyTo?: string;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  images?: { cid: string; filename: string; type: string; base64: string }[]; // shown inline via cid:
}

export async function sendEmail(opts: OutgoingEmail): Promise<{ ok: boolean; id?: string; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !opts.to?.trim()) return { ok: false, error: 'Resend not configured' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: opts.from || process.env.AGENT_EMAIL_FROM || 'The AI Atlas <onboarding@resend.dev>',
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
        ...(opts.text ? { text: opts.text } : {}),
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
        ...(opts.headers ? { headers: opts.headers } : {}),
        ...(opts.images?.length
          ? { attachments: opts.images.map((i) => ({ filename: i.filename, content: i.base64, content_type: i.type, content_id: i.cid })) }
          : {}),
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, error: `Resend ${res.status}: ${body.slice(0, 300)}` };
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: json.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'sendEmail failed' };
  } finally {
    clearTimeout(timer);
  }
}
