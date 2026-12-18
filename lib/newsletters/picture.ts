import { createElement } from 'react';
import { ImageResponse } from 'next/og';
import { ART_H, ART_W } from './art.ts';
import type { MailImage } from './types';

// SVG to the PNG an email carries. Attached to the message and shown inline
// (cid:), never linked: a work network may block the site, and mail programs
// hide linked pictures until someone asks for them.
export async function pictureFor(cid: string, svg: string | null): Promise<MailImage | null> {
  if (!svg) return null;
  try {
    const size = { width: ART_W * 2, height: ART_H * 2 };
    const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    const png = Buffer.from(await new ImageResponse(createElement('img', { src, ...size }), size).arrayBuffer());
    if (png.length < 1000 || png.subarray(1, 4).toString() !== 'PNG') return null;
    return { cid, filename: `${cid}.png`, type: 'image/png', base64: png.toString('base64') };
  } catch (e) {
    // The issue still goes out, with a plain coloured band in its place.
    console.error(`[newsletters] no picture for ${cid}: ${e instanceof Error ? e.message : 'render failed'}`);
    return null;
  }
}
