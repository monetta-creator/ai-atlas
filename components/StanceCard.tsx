import type { Stance } from '@/lib/types';
import { Meter, Tally } from '@/components/ui';

// A stance (one candidate answer to a question) as a card: code, title,
// holder, summary, the test that would move you off it, its strongest
// opposing stances, and the evidence behind its claims. Confidence is
// personal-layer (admin only).
export default function StanceCard({
  stance,
  admin,
  opposing,
  evidence,
}: {
  stance: Stance;
  admin: boolean;
  opposing: string[];
  evidence?: { supports: number; contradicts: number; neutral: number };
}) {
  const evTotal = evidence ? evidence.supports + evidence.contradicts + evidence.neutral : 0;
  return (
    <article className="rec-stance">
      <header className="rec-stance__head">
        <span className="mono rec-code">{stance.code}</span>
        {admin && <Meter label={stance.confidence_label} />}
      </header>
      <h3 className="rec-stance__title">{stance.title}</h3>
      {stance.holder && <p className="rec-stance__holder">Held by {stance.holder}</p>}
      {stance.summary && <p className="rec-stance__summary">{stance.summary}</p>}

      <div className="rec-stance__foot">
        <div className="rec-test">
          <span className="rec-test__label">Would move me off</span>
          <span>{stance.test}</span>
        </div>
        {opposing.length > 0 && (
          <p className="rec-stance__line">
            Strongest opposing: <span className="mono rec-stance__oppose">{opposing.join(', ')}</span>
          </p>
        )}
        {evTotal > 0 && evidence && (
          <div className="rec-stance__ev">
            <span className="rec-stance__line">Evidence behind its claims</span>
            <Tally supports={evidence.supports} contradicts={evidence.contradicts} neutral={evidence.neutral} labels={['Support', 'Contradict', 'Neutral']} />
          </div>
        )}
      </div>
    </article>
  );
}
