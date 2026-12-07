import { LIKELIHOOD_SCALE, likelihoodBand, type Judgment } from '@/lib/savant/story-types';
import { mdInline, type Allow, type Nums } from './md';

// The bottom line up front: each judgment as a card with the sentence, the
// seven-step ICD 203 likelihood ladder with its band marked (the word and the
// percent band are printed, so colour never carries it alone), a confidence
// chip, and the basis with its footnotes.

const CONF_DOTS: Record<Judgment['confidence'], number> = { low: 1, moderate: 2, high: 3 };

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function Ladder({ word }: { word: Judgment['likelihood'] }) {
  const band = likelihoodBand(word);
  const at = LIKELIHOOD_SCALE.findIndex((s) => s.word === word);
  return (
    <div className="sv2-ladder" role="img" aria-label={`${cap(word)}, ${band.lo} to ${band.hi} percent`}>
      <div className="sv2-ladder__steps" aria-hidden="true">
        {LIKELIHOOD_SCALE.map((s, i) => (
          <span key={s.word} className="sv2-ladder__step" data-on={i === at ? '' : undefined} data-side={i < 3 ? 'low' : i > 3 ? 'high' : 'mid'} title={`${cap(s.word)}: ${s.lo} to ${s.hi} percent`} />
        ))}
      </div>
      <div className="sv2-ladder__ends" aria-hidden="true"><span>Remote</span><span>Near certain</span></div>
    </div>
  );
}

export default function Judgments({ judgments, nums, allow }: { judgments: Judgment[]; nums: Nums; allow?: Allow }) {
  if (!judgments.length) return null;
  return (
    <section className="sv2-bottom sv2-bleed" id="bottom-line" aria-labelledby="sv2-bottom-h">
      <div className="sv2-bottom__head">
        <h2 id="sv2-bottom-h" className="sv2-h2">The bottom line</h2>
        <p className="sv2-bottom__sub">Savant&rsquo;s judgments, in the language intelligence analysts use for likelihood and confidence.</p>
      </div>
      <ol className="sv2-judgments">
        {judgments.map((j, i) => {
          const band = likelihoodBand(j.likelihood);
          return (
            <li key={i} className="sv2-judgment">
              <span className="sv2-judgment__n" aria-hidden="true">{i + 1}</span>
              <div className="sv2-judgment__body">
                <p className="sv2-judgment__text">{j.text}</p>
                <div className="sv2-judgment__scale">
                  <p className="sv2-judgment__word">
                    <strong>{cap(j.likelihood)}</strong>
                    <span className="sv2-judgment__band">{band.lo} to {band.hi} percent</span>
                  </p>
                  <Ladder word={j.likelihood} />
                  <span className="sv2-conf" data-conf={j.confidence}>
                    <span className="sv2-conf__dots" aria-hidden="true">
                      {[1, 2, 3].map((d) => <i key={d} data-on={d <= CONF_DOTS[j.confidence] ? '' : undefined} />)}
                    </span>
                    {cap(j.confidence)} confidence
                  </span>
                </div>
                <p className="sv2-judgment__basis">{mdInline(j.basis, nums, `j${i}`, allow)}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
