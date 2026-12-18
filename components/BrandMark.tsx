import { SCREEN_H } from '@/lib/brand-mark';

// The mark: an H made of seven dots, the middle one yellow. Many small things,
// one that matters. Seven dots hold up at 16px; the colour of the six comes
// from the text around it, so it works on any ground.
export const MARK_DOTS = [[2.75, 2.75], [2.75, 8], [2.75, 13.25], [13.25, 2.75], [13.25, 8], [13.25, 13.25]] as const;
export const MARK_R = 2.2;

// The large version, for 128px and up: one screen of dots with an H in it.
export function ScreenMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 512 512" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d={SCREEN_H.big.d} strokeWidth={SCREEN_H.big.width} />
      <path d={SCREEN_H.small.d} strokeWidth={SCREEN_H.small.width} />
    </svg>
  );
}

export default function BrandMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
      {MARK_DOTS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={MARK_R} />)}
      <circle cx="8" cy="8" r={MARK_R} fill="var(--brand-yellow)" />
    </svg>
  );
}
