import { notFound } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { getThesisReport } from '@/lib/data';
import { gateThesisNarrative } from '@/lib/thesis/citations';
import { dateLabel } from '@/lib/format';
import PageTop from '@/components/PageTop';
import ThesisReportView from '@/components/ThesisReportView';
import { Callout, Icon } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Thesis report · The AI Atlas' };

const UUID_RE = /^[0-9a-f-]{36}$/i;

// Public, read-only view of a saved thesis report (the share link the /theses
// console mints). Like /reports/[id]: no session required (proxy allow-list), no
// public index. The narrative is re-gated against the frozen pack before render,
// so even a tampered row could never link outside its own evidence.
export default async function ThesisReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const [admin, row] = await Promise.all([isAdmin(), getThesisReport(id)]);
  if (!row) notFound();
  const report = { ...row, narrative: gateThesisNarrative(row.narrative, row.pack) };
  const when = dateLabel(report.generated_at) ?? report.generated_at.slice(0, 10);

  return (
    <section className="wrap rec-doc">
      <PageTop
        pathname={`/thesis-report/${report.id}`}
        label={report.title.length > 60 ? `${report.title.slice(0, 60)}…` : report.title}
        viewer={{ admin, portal: admin }}
        infoKey="/thesis-report/[id]"
        compact
        title={
          <div className="rec-head">
            <p className="rec-kicker"><Icon name="flag" size={14} />Thesis report</p>
            <h1>{report.title}</h1>
            <p className="rec-meta">Generated {when}, grounded only in the Atlas&apos;s tracked signals</p>
          </div>
        }
        action={
          <a href={`/thesis-report/${report.id}/pdf`} className="btn btn--primary"><Icon name="download" />Download PDF</a>
        }
      />

      <Callout label="The thesis" icon="flag">
        <p>{report.statement}</p>
      </Callout>

      <ThesisReportView report={report} />
    </section>
  );
}
