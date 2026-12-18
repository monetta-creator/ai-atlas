import { isDefaultReportTitle } from '@/lib/brand';
import Link from 'next/link';
import { SIGNAL_LENS_LABEL, formatDateRange } from '@/lib/format';
import type { Report } from '@/lib/types';
import ReportDisclaimer from './ReportDisclaimer';
import { Icon } from '@/components/ui';

// Public, read-only render of a saved report (the /reports/[id] view the home
// page links to), as a Native document (2026-12-06). Server component: no
// editing, no client JS. HTML is sanitized at the page boundary; we still
// strip a leading heading so the section title isn't duplicated (mirrors the
// PDF).
const stripLeadingHeading = (html: string) => html.replace(/^\s*<h[1-3]\b[^>]*>[\s\S]*?<\/h[1-3]>\s*/i, '');

function Prose({ html }: { html: string }) {
  return <div className="report-prose" dangerouslySetInnerHTML={{ __html: stripLeadingHeading(html) }} />;
}

export default function ReportReadView({ title, report }: { title: string; report: Report }) {
  const { narrative, range, lenses, generatedAt, touches } = report;
  const when = generatedAt.slice(0, 10);
  const lensesWithContent = lenses.filter((l) => narrative.perLens[l]);
  // Creative editorial title leads (large); the report name + date + generated go in the
  // byline beneath. Legacy auto-titles ("AI Atlas <range>") fall back to the name as the
  // headline so older reports still read cleanly.
  const creative = title && !isDefaultReportTitle(title) ? title : '';
  const headline = creative || `Halftone Report, ${formatDateRange(range.from, range.to)}`;
  const byline = creative
    ? `Halftone Report for ${formatDateRange(range.from, range.to)}, generated ${when}.`
    : `Generated ${when}.`;

  return (
    <article className="rp-doc">
      <header className="rp-doc-head">
        <p className="rp-doc-kind"><Icon name="chart" size={14} />Period report</p>
        <h1 className="rp-doc-title">{headline}</h1>
        <p className="rp-doc-meta">{byline}</p>
      </header>

      {narrative.macroSurvey && (
        <section className="rp-doc-section">
          <h2>Period summary</h2>
          <Prose html={narrative.macroSurvey} />
        </section>
      )}

      {/* The per-lens callouts, one card per lens. */}
      {lensesWithContent.length > 0 && (
        <div className="callout-grid rp-doc-section">
          {lensesWithContent.map((l) => {
            const c = narrative.callouts[l];
            return (
              <div key={l} className="callout-box">
                <div className="callout-box-lens">{SIGNAL_LENS_LABEL[l]}</div>
                <div className="callout-box-text">{c && c.trim() ? c : '–'}</div>
              </div>
            );
          })}
        </div>
      )}

      {narrative.claimsRecap && (
        <section className="rp-doc-section">
          <h2>Claims recap</h2>
          <Prose html={narrative.claimsRecap} />
        </section>
      )}

      {lensesWithContent.map((l) => (
        <section key={l} className="rp-doc-section">
          <h2>{SIGNAL_LENS_LABEL[l]}</h2>
          <Prose html={narrative.perLens[l] as string} />
        </section>
      ))}

      {touches.length > 0 && (
        <section className="rp-doc-section">
          <h2>Claims and bridge-claims touched <small>{touches.length} records</small></h2>
          <ul className="rp-rows">
            {touches.map((t) => (
              <li key={t.code} className="rp-row" style={{ gridTemplateColumns: '56px minmax(0, 1fr) auto' }}>
                {t.href && t.href !== '#'
                  ? <Link href={t.href} className="rp-tag">{t.code}</Link>
                  : <span className="rp-tag">{t.code}</span>}
                <span className="rp-row-title">{t.statement}</span>
                <span className="rp-row-end">{t.signal_count} signal{t.signal_count === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ReportDisclaimer variant="screen" />
    </article>
  );
}
