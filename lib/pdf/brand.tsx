import type { ReactNode } from 'react';
import { Circle, G, Path, Rect, Svg } from '@react-pdf/renderer';
import { SCREEN_H } from '../brand-mark';
import { INK, PINK, YELLOW, sheaf, tables, type MarketLine, type NameKey, type Standing } from '../newsletters/art';
import { EM, WORDMARKS } from '../newsletters/letters';

// Halftone's drawn parts for the PDFs: the names as outlines (no font needed),
// the dot-screen H, and the publications' pictures from the same shapes the
// emails and the web pages use (lib/newsletters/art.ts).

export function NameMark({ name, size, color }: { name: NameKey; size: number; color: string }): ReactNode {
  const w = WORDMARKS[name];
  // The letters start a little inside their box; pull them back to the margin.
  const left = EM * 0.055;
  return (
    <Svg width={((w.width - left) * size) / EM} height={size} viewBox={`${left} ${-EM * 0.76} ${w.width - left} ${EM}`}>
      <Path d={w.d} fill={color} />
    </Svg>
  );
}

export function ScreenH({ size, color }: { size: number; color: string }): ReactNode {
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      {[SCREEN_H.big, SCREEN_H.small].map((l) => (
        <Path key={l.width} d={l.d} stroke={color} strokeWidth={l.width} strokeLinecap="round" fill="none" />
      ))}
    </Svg>
  );
}

// A month of prices meeting at today, the day's stories fanning out.
export function EditionArt({ rows, stories, front, box }: { rows: MarketLine[]; stories: number; front: number; box: { w: number; h: number; top: number } }): ReactNode {
  const s = sheaf(rows, stories, front, box);
  if (!s) return null;
  const line = (d: string, width: number, color: string) => <Path d={d} stroke={color} strokeWidth={width} strokeLinejoin="round" fill="none" />;
  return (
    <Svg width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`}>
      {line(s.thin, 0.7, INK)}
      {s.rays.map((d) => <G key={d}>{line(d, 5, YELLOW)}{line(d, 2.6, INK)}</G>)}
      {s.lines.map((d) => <G key={d}>{line(d, 3.6, YELLOW)}{line(d, 1.8, INK)}</G>)}
      <Circle cx={s.knot.x} cy={s.knot.y} r={4} fill={INK} />
    </Svg>
  );
}

// Each judgment a slab standing on its sources; the legs run off the bottom.
export function SavantArt({ judgments, box }: { judgments: Standing[]; box: { w: number; h: number; top: number } }): ReactNode {
  const set = tables(judgments, box);
  if (set.length < 2) return null;
  return (
    <Svg width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`}>
      {set.map((t) => (
        <G key={t.x}>
          {t.legs.map((l) => <Rect key={l.x} x={l.x} y={t.y} width={l.w} height={box.h - t.y} fill={PINK} />)}
          <Rect x={t.x} y={t.y} width={t.w} height={t.h} fill="#ffffff" />
        </G>
      ))}
    </Svg>
  );
}
