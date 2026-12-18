import type { NextRequest } from 'next/server';
import { isAdmin } from '@/lib/auth';
import { getEditionForDay } from '@/lib/data';
import { buildEditionDeck } from '@/lib/edition/deck';
import { renderCostDeckPdf } from '@/lib/pdf/costs-deck';
import { dateLabel } from '@/lib/format';
import { isRealDay } from '@/lib/route-shapes';

// The 16:9 deck of one day's Daily Edition, the SECONDARY format since
// 2026-09-26 (the newspaper PDF at ../pdf is the primary download; this route
// keeps the deck reachable behind the smaller "Deck" button). Same gate as
// app/blotter/[day]/page.tsx: public once published, an admin may pull an
// unpublished day.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest, ctx: { params: Promise<{ day: string }> }): Promise<Response> {
  const { day } = await ctx.params;
  if (!isRealDay(day)) return new Response('Not found', { status: 404 });

  const edition = await getEditionForDay(day);
  if (!edition) return new Response('Not found', { status: 404 });
  const admin = await isAdmin();
  if (!(edition.is_published || admin)) return new Response('Not found', { status: 404 });

  const origin = req.nextUrl.origin || process.env.APP_BASE_URL || '';
  const deck = buildEditionDeck(edition, origin);
  const buf = await renderCostDeckPdf(deck, {
    footerLabel: `Daily Edition · ${dateLabel(day)} · Halftone`,
    tone: 'yellow',
    docTitle: `Daily edition deck, ${dateLabel(day)}, Halftone`,
  });

  return new Response(new Uint8Array(buf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="halftone-edition-deck-${day}.pdf"`,
      'cache-control': 'no-store',
    },
  });
}
