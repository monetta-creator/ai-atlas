import type { NextRequest } from 'next/server';
import { unsubscribeByToken } from '@/lib/mutations/newsletters';

// Leaving the Atlas newsletters. The token in the link is the whole proof, and
// only a POST changes anything: mail scanners open every link in a message, so
// a GET just goes to the page with the button. Two kinds of POST arrive here,
// the page's own form and a mail client's one-click (RFC 8058, body
// List-Unsubscribe=One-Click). Both answer the same for a real token and a
// made-up one, and never say whose it is.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

function page(req: NextRequest, token: string, done: boolean): Response {
  const path = `/unsubscribe/${encodeURIComponent(token.slice(0, 64) || 'link')}${done ? '?done=1' : ''}`;
  return new Response(null, { status: 303, headers: { Location: new URL(path, req.nextUrl.origin).toString(), 'Cache-Control': 'no-store' } });
}

export async function GET(req: NextRequest): Promise<Response> {
  return page(req, req.nextUrl.searchParams.get('t') ?? '', false);
}

export async function POST(req: NextRequest): Promise<Response> {
  const token = req.nextUrl.searchParams.get('t') ?? '';
  const form = await req.formData().catch(() => null);
  if (TOKEN_RE.test(token)) await unsubscribeByToken(token);
  if (form?.get('List-Unsubscribe') === 'One-Click') return new Response('Unsubscribed.', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  return page(req, token, true);
}
