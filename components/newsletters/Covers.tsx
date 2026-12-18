import Link from 'next/link';
import type { ReactNode } from 'react';
import { longDay } from '@/lib/newsletters/layout';
import { NEWSLETTERS, type NewsletterKey } from '@/lib/newsletters/types';
import { paperField, type MarketLine, type PaperDot, type Standing } from '@/lib/newsletters/art';
import { FieldPicture, NameMark, SheafSvg, StandingPicture } from './Pictures';

// The /newsletters shelf: one cover per publication, drawn from its latest
// issue, the whole cover a link to its home. The picture runs off the bottom
// edge, so a cover without one is still a finished block of colour.

const BOX = { w: 360, h: 270 };
const HOME: Record<NewsletterKey, string> = { edition: '/blotter', preprint: '/research', savant: '/savant' };

interface CoverProps { headline?: string; day?: string }

function Cover({ name, headline, day, children }: CoverProps & { name: NewsletterKey; children: ReactNode }) {
  const n = NEWSLETTERS[name];
  return (
    <div className="nl-shelf__item">
      <Link href={HOME[name]} className="nl-cover" data-name={name}>
        <h2 className="nl-cover__name"><NameMark name={name} /><span className="nl-sr">{n.name}</span></h2>
        <span className="nl-cover__headline">{headline ?? 'The first issue is on its way'}</span>
        {day && <span className="nl-cover__day">{name === 'savant' ? `Week ending ${longDay(day)}` : longDay(day)}</span>}
        <span className="nl-cover__art">{children}</span>
      </Link>
      <p className="nl-shelf__about"><b>{n.cadence}.</b> {n.blurb}</p>
    </div>
  );
}

export function EditionCover({ rows, stories, front, ...rest }: CoverProps & { rows: MarketLine[]; stories: number; front: number }) {
  return <Cover name="edition" {...rest}><SheafSvg rows={rows} stories={stories} front={front} box={{ ...BOX, top: 8 }} /></Cover>;
}

export function PreprintCover({ dots, ...rest }: CoverProps & { dots: PaperDot[] }) {
  return <Cover name="preprint" {...rest}>{dots.length >= 50 && <FieldPicture field={paperField(dots, BOX)} box={BOX} />}</Cover>;
}

export function SavantCover({ judgments, ...rest }: CoverProps & { judgments: Standing[] }) {
  return <Cover name="savant" {...rest}><StandingPicture judgments={judgments} box={{ ...BOX, top: 30 }} /></Cover>;
}
