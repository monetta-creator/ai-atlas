import { NextResponse } from 'next/server';
import { getFrontierDots, getFrontierRange } from '@/lib/data';
import { SCORE_BARS, STRONG_SCORE } from '@/lib/research/frontier/core';

export const dynamic = 'force-dynamic';

// The Frontier map's dots at one score bar. Public: the same papers the
// Research pages list. A minute in the browser, so changing the bar back and
// forth does not ask twice.
export async function GET(req: Request) {
  const min = Number(new URL(req.url).searchParams.get('min') ?? STRONG_SCORE);
  if (!(SCORE_BARS as readonly number[]).includes(min)) return NextResponse.json({ error: 'min must be 75, 70 or 55' }, { status: 400 });
  const range = await getFrontierRange();
  if (!range) return NextResponse.json({ first: null, dots: [] });
  const dots = await getFrontierDots(range.first, min);
  return NextResponse.json({ first: range.first, min, dots }, { headers: { 'Cache-Control': 'private, max-age=60' } });
}
