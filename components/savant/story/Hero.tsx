import type { SavantStory } from '@/lib/savant/story-types';
import { dateLabel } from '@/lib/format';

// The cover moment on the web, echoing the PDF's cobalt cover: the
// signature, the issue line, the kicker, the title, the dek, the question
// the investigation set out to answer, and the reading facts. The arcs are
// decoration only (aria-hidden), drawn once, never animated.
export default function Hero({ story, issueNumber, weekEnd, exhibitCount }: {
  story: SavantStory; issueNumber: number; weekEnd: string; exhibitCount: number;
}) {
  return (
    <header className="sv2-hero sv2-bleed">
      <svg className="sv2-hero__arcs" viewBox="0 0 600 600" aria-hidden="true" focusable="false">
        {[90, 150, 210, 270, 330, 390].map((r) => <circle key={r} cx="520" cy="80" r={r} />)}
        <path d="M0 520 C 160 420, 320 610, 600 470" />
      </svg>
      <div className="sv2-hero__inner">
        <div className="sv2-hero__top">
          <span className="sv2-hero__sig">Savant</span>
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
