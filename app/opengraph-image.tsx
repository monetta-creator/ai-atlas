import { ImageResponse } from 'next/og';
import { BRAND_NAME, ONE_LINER } from '@/lib/brand';
import { screenSvg } from '@/lib/brand-mark';
import { BLUE } from '@/lib/newsletters/art';
import { EM, WORDMARKS } from '@/lib/newsletters/letters';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// The social card every page shares by default: the name in the publications'
// lettering, the one-liner, and the mark as a full screen of dots.

export const alt = `${BRAND_NAME}. ${ONE_LINER}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const uri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const NAME_SIZE = 104;
const name = WORDMARKS.halftone;
const nameW = Math.ceil((name.width * NAME_SIZE) / EM);
const nameSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-EM * 0.8} ${name.width} ${EM}" width="${nameW}" height="${NAME_SIZE}"><path d="${name.d}" fill="#ffffff"/></svg>`;

export default async function OpengraphImage() {
  const schibsted = await readFile(join(process.cwd(), 'lib/pdf/fonts/SchibstedGrotesk-Regular.ttf'));
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 84px 0 76px', background: BLUE, color: '#ffffff' }}>
        <div style={{ display: 'flex', flexDirection: 'column', width: 600 }}>
          <img src={uri(nameSvg)} width={nameW} height={NAME_SIZE} alt="" />
          <div style={{ marginTop: 34, fontFamily: 'Schibsted', fontSize: 40, lineHeight: 1.32 }}>{ONE_LINER.replace('Halftone reads', 'Reads')}</div>
        </div>
        <img src={uri(screenSvg('#ffffff', 380))} width={380} height={380} alt="" />
      </div>
    ),
    { ...size, fonts: [{ name: 'Schibsted', data: schibsted, style: 'normal', weight: 400 }] }
  );
}
