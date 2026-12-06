import Link from 'next/link';
import type { SavedThesisReport } from '@/lib/types';
import ThesisStatsView from './ThesisStatsView';
import { EvidenceTypeTag } from './SignalBadges';
import { RecList, RecSection } from '@/components/records/RecordParts';

// Public, read-only render of a saved thesis report. Server component, no client
// JS. The narrative HTML is re-gated against the frozen pack at the page boundary
// before it reaches this component, and the pack is guest-safe by construction.

const STANCE_WORD: Record<string, string> = {
  supports: 'supporting',
  contradicts: 'contradicting',
  mixed: 'mixed',
  neutral: 'neutral',
  untyped: 'no direction',
};

function Prose({ html }: { html: string }) {
  return <div className="report-prose" dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function ThesisReportView({ report }: { report: SavedThesisReport }) {
  const { pack, narrative } = report;
  // Older saved packs predate some fields; read them as empty.
  const claims = pack.claims ?? [];
  const signals = pack.signals ?? [];
  const peripheral = pack.peripheral ?? [];
  const notes = pack.notes ?? [];

  return (
    <article className="rec-thesisreport">
      <RecSection title="Evidence at a glance">
        <ThesisStatsView stats={pack.stats} delta={pack.delta} />
      </RecSection>

      {claims.length > 0 && (
        <RecSection title="Mapped claims" count={claims.length}>
          <RecList
            items={claims.map((c) => ({
              key: c.code,
              href: c.href,
              lead: <span className="mono rec-code">{c.code}</span>,
              text: c.statement,
              end: <span className="rec-date">{c.signal_count} signal{c.signal_count === 1 ? '' : 's'}</span>,
            }))}
          />
        </RecSection>
      )}

      {narrative.reading && (
        <RecSection title="What the signals show"><Prose html={narrative.reading} /></RecSection>
      )}

      {narrative.counterweight && (
        <RecSection title="The other read and what is missing"><Prose html={narrative.counterweight} /></RecSection>
      )}

      {narrative.bottomLine && (
        <RecSection title="Bottom line"><Prose html={narrative.bottomLine} /></RecSection>
      )}

      {!narrative.reading && !narrative.counterweight && !narrative.bottomLine && (
        <p className="rec-empty rec-section">
          This run was saved as an evidence pack only: the statistics and signal list above are the
          report, with no AI narrative.
        </p>
      )}

      <RecSection title="Matched signals" count={signals.length}>
        <ul className="rec-sigs">
          {signals.map((s) => (
            <li key={s.id}>
              <span className="mono rec-code">{s.tag}</span>
              <span className="rec-sigs__main">
                <Link href={`/signals/${s.id}`} className="rec-sigs__title">{s.title}</Link>
                <span className="rec-sigs__meta">
                  <span>{s.published_at ?? 'Undated'}</span>
                  {s.significance && <span>{s.significance.charAt(0).toUpperCase() + s.significance.slice(1)} significance</span>}
                  <span>{(STANCE_WORD[s.stance] ?? s.stance).replace(/^./, (c) => c.toUpperCase())}</span>
                  {s.source_domain && <span>{s.source_domain}</span>}
                  {s.evidenceType && <EvidenceTypeTag evidenceType={s.evidenceType} />}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </RecSection>

      {peripheral.length > 0 && (
        <RecSection title="Touches a mapped claim, off-thesis" count={peripheral.length}>
          <p className="rec-thstats__line" style={{ marginBottom: 'var(--space-3)' }}>
            These signals touch a claim this thesis maps to, but scored below the relevance bar for the
            thesis statement itself. Not cited by the narrative above.
          </p>
          <ul className="rec-sigs rec-sigs--quiet">
            {peripheral.map((s) => (
              <li key={s.id}>
                <span className="mono rec-code">{s.tag}</span>
                <span className="rec-sigs__main">
                  <Link href={`/signals/${s.id}`} className="rec-sigs__title">{s.title}</Link>
                  {s.relevanceWhy && <span className="rec-sigs__meta"><span>{s.relevanceWhy}</span></span>}
                </span>
              </li>
            ))}
          </ul>
        </RecSection>
      )}

      {notes.length > 0 && <p className="rec-warning rec-section">{notes.join(' ')}</p>}

      <p className="rec-footnote">
        Orientation, not proof. Every statistic in this report is computed directly from the Atlas&apos;s
        signal corpus; the narrative, where present, is AI-written over that frozen evidence only, and
        every link is checked against it. Coverage limits are stated above; absence of evidence here is
        not evidence of absence.
      </p>
    </article>
  );
}
