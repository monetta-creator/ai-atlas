import type { SavantStory } from '@/lib/savant/story-types';
import { dateLabel } from '@/lib/format';
import { standings } from '@/lib/savant/mail';
import { NameMark, StandingPicture } from '@/components/newsletters/Pictures';

// The cover moment on the web, in Savant's red like its email: the name, the
// issue line, the kicker, the title, the dek, the question the investigation
// set out to answer, and the reading facts. The picture is the issue's own:
// every judgment a slab standing on its sources.
export default function Hero({ story, issueNumber, weekEnd, exhibitCount }: {
  story: SavantStory; issueNumber: number; weekEnd: string; exhibitCount: number;
}) {
  return (
    <header className="sv2-hero sv2-bleed">
      <StandingPicture className="sv2-hero__art" judgments={standings(story)} />
      <div className="sv2-hero__inner">
        <div className="sv2-hero__top">
          <span className="sv2-hero__sig"><NameMark name="savant" /><span className="nl-sr">Savant</span></span>
          <span className="sv2-hero__issue">Issue No. {issueNumber} · Week ending {dateLabel(weekEnd) ?? weekEnd}</span>
        </div>
        <p className="sv2-hero__kicker">{story.kicker}</p>
        <h1 className="sv2-hero__title">{story.title}</h1>
        <p className="sv2-hero__dek">{story.dek}</p>
        <div className="sv2-hero__question">
          <span className="sv2-hero__qlabel">The question</span>
          <p>{story.question}</p>
        </div>
        <p className="sv2-hero__meta">
          {story.readMinutes} minute read · {story.sources.length} sources · {exhibitCount} exhibit{exhibitCount === 1 ? '' : 's'} · By Savant
        </p>
      </div>
    </header>
  );
}
