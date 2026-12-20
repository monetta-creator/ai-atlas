import { NextResponse } from 'next/server';
import { getFrontierPaper } from '@/lib/data';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One paper for the panel beside the map. Public, by the paper page's own
// test: kept, and not hidden by hand. Anything else is a 404.
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const paper = await getFrontierPaper(id);
  if (!paper) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json(paper, { headers: { 'Cache-Control': 'private, max-age=60' } });
}
