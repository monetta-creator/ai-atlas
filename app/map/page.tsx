import { isAdmin, isPreview } from '@/lib/auth';
import { getEditContext } from '@/lib/content';
import {
  getQuestions, getAsOf, getArgumentGapScan, reconcileArgumentGapScan, getTargets,
  getLatestThesisReports, getThesisDesk, getTopClaims, getCalibration,
} from '@/lib/data';
import {
  diagnoseArgumentGapsAction, dismissArgumentGapAction, clearArgumentGapScanAction,
} from '@/lib/actions';
import QuestionCard from '@/components/QuestionCard';
import Editable from '@/components/Editable';
import PageTop from '@/components/PageTop';
import ShareNotice from '@/components/ShareNotice';
import ArgumentGapPanel from '@/components/ArgumentGapPanel';
import ThesisStrip from '@/components/ThesisStrip';
import ThesisTracker from '@/components/dashboard/ThesisTracker';
import TopClaimsPanel from '@/components/dashboard/TopClaimsPanel';
import ConfidenceMovementPanel from '@/components/dashboard/ConfidenceMovementPanel';
import { descriptionFor } from '@/lib/page-info';
import { ButtonLink } from '@/components/ui';

export const dynamic = 'force-dynamic';
// Hosts the AI gap-diagnosis action (admin).
export const maxDuration = 60;
export const metadata = { title: 'Claims & Theses · The AI Atlas', description: descriptionFor('/map') };

// Claims & Theses, layered as the deal workflow reads: the standing THESES
// first (the entry: how a strategist thinks), the CLAIMS ledger beneath them
// (the proof layer), then THE FRAME (the questions the claims settle on, plus
// the map-wide gap diagnosis for admins). The admin
// thesis desk shows every active thesis and links the workflow page; guests
// keep the report-anchored tracker (guest-safe by construction).
export default async function ArgumentMap() {
  const admin = await isAdmin();
  const preview = await isPreview();
  const personal = admin && !preview;
  const { editing, txt } = await getEditContext();

  const [questions, asOf, topClaims, guestTheses, desk, calibration] = await Promise.all([
    getQuestions(personal),
    getAsOf(),
    getTopClaims(personal, 10),
    personal ? Promise.resolve([]) : getLatestThesisReports(8),
    personal ? getThesisDesk() : Promise.resolve([]),
    personal ? getCalibration() : Promise.resolve(null),
  ]);

  // The persisted map-wide gap scan (admin-only), reconciled so a recommendation
  // whose code has since become a live claim/bridge never resurfaces.
  let gapScan = null;
  if (personal) {
    const [scan, { claims, bridges }] = await Promise.all([getArgumentGapScan(), getTargets()]);
    gapScan = reconcileArgumentGapScan(scan, new Set([...claims, ...bridges].map((t) => t.code)));
  }

  return (
    <section className="wrap rec-page">
      <PageTop
        pathname="/map"
        label="Claims & Theses"
        viewer={{ admin: personal, portal: personal }}
        title={
          <Editable
            as="h1"
            k="home.hero.title"
            value={txt('home.hero.title', 'Claims & Theses')}
            editing={editing}
          />
        }
      />

      {!personal && <ShareNotice asOf={asOf} />}

      {/* 1 · Theses: the hypotheses being tracked. Admin sees every active
          thesis (desk cards -> the workflow page); guests see the latest
          public report per thesis. */}
      {personal ? (
        <ThesisStrip entries={desk} />
      ) : (
        <ThesisTracker entries={guestTheses} admin={false} />
      )}

      {/* 2 · Claims: the ledger. Evidence counts are public; the confidence
          word and the move log are personal-layer (stripped/withheld). */}
      <div className={personal && calibration ? 'rec-split' : undefined}>
        <TopClaimsPanel claims={topClaims} personal={personal} />
        {personal && calibration && <ConfidenceMovementPanel moves={calibration.moves} />}
      </div>

      {/* 3 · The frame: the questions the claims settle on. */}
      <section className="rec-section">
        <header className="rec-section__head">
          <h2>The questions</h2>
          <span className="rec-section__count">{questions.length} questions frame every claim</span>
          <span className="rec-section__aside">
            <ButtonLink href="/bridges" variant="plain" size="sm" icon="bridge">Bridges</ButtonLink>
            <ButtonLink href="/concepts" variant="plain" size="sm" icon="bulb">Concepts</ButtonLink>
          </span>
        </header>

        {personal && (
          <ArgumentGapPanel
            initial={gapScan}
            diagnose={diagnoseArgumentGapsAction}
            dismiss={dismissArgumentGapAction}
            clear={clearArgumentGapScanAction}
          />
        )}

        <nav className="rec-qlist" aria-label="Questions">
          {questions.map((qq) => (
            <QuestionCard key={qq.id} q={qq} admin={personal} />
          ))}
        </nav>
      </section>
    </section>
  );
}
