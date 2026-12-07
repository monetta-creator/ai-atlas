import Link from 'next/link';
import { adminGate } from '@/lib/admin-gate';
import { getSavantPrefs, getNotebookWeeks, getNotebook } from '@/lib/data/savant';
import { listSavantIssues } from '@/lib/data/savant-issues';
import { getNavCounts } from '@/lib/data';
import { averageByTask, getControlRates, getLatestDiagnostics, getLedger, getTaskCostHistory } from '@/lib/data/savant-control';
import { checkSavantBudget } from '@/lib/savant/budget';
import { weekEndFor, isoDay } from '@/lib/savant/week';
import { dateLabel } from '@/lib/format';
import PageTop from '@/components/PageTop';
import DeskNotebook from '@/components/savant/DeskNotebook';
import RunIssueButton from '@/components/savant/RunIssueButton';
import ControlPanel from '@/components/savant/control/ControlPanel';
import StatusStrip from '@/components/savant/control/StatusStrip';
import RetireButton from '@/components/savant/control/RetireButton';
import { Badge, Empty } from '@/components/ui';
import { getFeatureStats, getRecentJobOfKind } from '@/lib/data/jobs';

export const dynamic = 'force-dynamic';
// The run button's server action researches, writes and edits an issue in
// legs of up to 740s; the page's maxDuration covers it (the cron routes' 800).
export const maxDuration = 800;
export const metadata = { title: 'Savant control panel · The AI Atlas' };

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

// The next time a weekly cron fires (UTC), and how far away it is.
function nextRun(now: Date, days: number[], hh: number, mm: number): Date {
  for (let i = 0; i < 8; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i, hh, mm));
    if (days.includes(d.getUTCDay()) && d > now) return d;
  }
  return now;
}
function whenLabel(d: Date): string {
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `${day}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}
function relLabel(ms: number): string {
  const h = Math.round(ms / 3_600_000);
  if (h < 1) return 'within the hour';
  if (h < 24) return `in ${h} h`;
  const d = Math.floor(h / 24);
  return `in ${d} day${d === 1 ? '' : 's'}${h % 24 ? ` ${h % 24} h` : ''}`;
}

const DIRECTION_WORD: Record<string, string> = { strengthened: 'Strengthened', weakened: 'Weakened', unchanged: 'Unchanged', closed: 'Closed' };
const STATUS_TONE = { ok: 'positive', fallback: 'warning', skipped: 'neutral', error: 'critical' } as const;

// The Savant control panel (2026-12-06; was the desk): status and schedule,
// the model for every weekly task with its projected and actual cost, the
// steering controls (advisory: Savant still chooses), the runs with their
// leg diagnostics, the hypothesis ledger, and the notebook.
export default async function SavantDeskPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const gate = await adminGate('/savant/desk', 'Savant control panel');
  if (gate) return gate;

  const sp = await searchParams;
  const now = new Date();
  const currentWeek = weekEndFor(isoDay(now));
  const week = sp.week && WEEK_RE.test(sp.week) ? sp.week : currentWeek;

  const [prefs, weeks, rows, counts, issues, rates, history, diag, ledger] = await Promise.all([
    getSavantPrefs(),
    getNotebookWeeks(12),
    getNotebook(week),
    getNavCounts().catch(() => null),
    listSavantIssues(20, false),
    getControlRates().catch(() => ({})),
    getTaskCostHistory(8).catch(() => []),
    getLatestDiagnostics().catch(() => null),
    getLedger().catch(() => ({ open: [], closed: 0, retired: 0 })),
  ]);
  const [runStats, lastRun, budget] = await Promise.all([
    getFeatureStats().catch(() => null),
    getRecentJobOfKind('savant_issue', { admin: true, keyId: null }, { subject: week, withinMin: 24 * 60 }).catch(() => null),
    checkSavantBudget(currentWeek, prefs.budget_usd).catch(() => ({ ok: true, spentUsd: 0, capUsd: prefs.budget_usd })),
  ]);
  const weekIssue = issues.find((i) => i.week_end === week) ?? null;

  const notebookAt = nextRun(now, [1, 2, 3, 4, 5], 17, 15);
  const planAt = nextRun(now, [1], 17, 15);
  const issueAt = nextRun(now, [5], 20, 0);
  const schedule = [
    { label: 'Notebook', when: whenLabel(notebookAt), rel: relLabel(notebookAt.getTime() - now.getTime()) },
    { label: 'Monday plan', when: whenLabel(planAt), rel: relLabel(planAt.getTime() - now.getTime()) },
    { label: 'Friday issue', when: whenLabel(issueAt), rel: `${relLabel(issueAt.getTime() - now.getTime())} · resume sweeps 20:20 to 21:20` },
  ];

  return (
    <section className="wrap" style={{ paddingBottom: 140 }}>
      <PageTop
        pathname="/savant/desk"
        label="Control panel"
        viewer={{ admin: true, portal: true }}
        counts={counts}
      >
        Steer Savant, choose its models and watch what it costs. It stays autonomous: these settings shape its choices, they do not make them.
      </PageTop>

      <div className="svc">
        <StatusStrip enabled={prefs.enabled} emailEnabled={prefs.email_enabled} spent={budget.spentUsd} cap={budget.capUsd} schedule={schedule} />

        <ControlPanel
          initial={{ models: prefs.models, steer: prefs.steer, budgetUsd: prefs.budget_usd, editorName: prefs.editor_name }}
          rates={rates}
          averages={averageByTask(history)}
          history={history}
        />

        <section className="svc-section" aria-labelledby="svc-runs">
          <div className="svc-section__head">
            <h2 id="svc-runs" className="svc-h2">Runs</h2>
            <p className="svc-lede">Week ending {dateLabel(week) ?? week}: {weekIssue ? `issue No. ${weekIssue.issueNumber ?? ''} is published.` : 'no issue yet.'} A run continues where the last one paused; Rebuild starts the week over.</p>
          </div>
          <RunIssueButton weekEnd={week} hasIssue={Boolean(weekIssue)} stats={runStats} initialJob={lastRun} />

          <div className="svc-card svc-card--flush">
            <h3 className="svc-h3">Latest issue, leg by leg</h3>
            {!diag ? (
              <p className="svc-muted">No issue yet.</p>
            ) : !diag.diagnostics || !diag.diagnostics.length ? (
              <p className="svc-muted">{diag.title} ({dateLabel(diag.week) ?? diag.week}) predates leg diagnostics. They start with the first Savant 2 issue.</p>
            ) : (
              <div className="table-wrap">
                <table className="table svc-diag">
                  <caption className="sr-only">Leg diagnostics for {diag.title}</caption>
                  <thead><tr><th>Leg</th><th>Status</th><th>Model</th><th className="num">Time</th><th>Note</th></tr></thead>
                  <tbody>
                    {diag.diagnostics.map((d, i) => (
                      <tr key={`${d.leg}-${i}`}>
                        <td>{d.leg}</td>
                        <td><Badge tone={STATUS_TONE[d.status]}>{d.status === 'ok' ? 'OK' : d.status.charAt(0).toUpperCase() + d.status.slice(1)}</Badge></td>
                        <td className="svc-mono">{d.model ?? '–'}</td>
                        <td className="num">{d.ms !== undefined ? `${(d.ms / 1000).toFixed(1)} s` : '–'}</td>
                        <td className="svc-diag__note">{d.note ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="svc-card svc-card--flush">
            <h3 className="svc-h3">Issues</h3>
            {issues.length === 0 ? (
              <Empty icon="quill" title="No issue yet">The Friday run writes one at 20:00 UTC; Run writes this week&apos;s now.</Empty>
            ) : (
              <ul className="svc-issues">
                {issues.map((i) => (
                  <li key={i.id}>
                    <span className="svc-issues__no num">{i.issueNumber ?? '–'}</span>
                    <span className="svc-issues__week">{dateLabel(i.week_end) ?? i.week_end}</span>
                    <Link className="svc-issues__title" href={`/savant/${i.week_end}`}>{i.title}</Link>
                    {!i.is_published && <Badge>Draft</Badge>}
                    <span className="svc-issues__links">
                      <Link href={`/savant/${i.week_end}`} className="btn btn--secondary btn--sm">Read</Link>
                      <a href={`/savant/${i.week_end}/pdf`} className="btn btn--secondary btn--sm">PDF</a>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="svc-section" aria-labelledby="svc-ledger">
          <div className="svc-section__head">
            <h2 id="svc-ledger" className="svc-h2">Hypothesis ledger</h2>
            <p className="svc-lede">{ledger.open.length} open, {ledger.closed} closed, {ledger.retired} retired. Savant reads the open ones each Friday and must settle or retire each by its horizon; Retire withdraws one now.</p>
          </div>
          {ledger.open.length === 0 ? (
            <p className="svc-muted">No open hypotheses.</p>
          ) : (
            <ul className="svc-ledger">
              {ledger.open.map((h) => (
                <li key={h.id}>
                  <p className="svc-ledger__statement">{h.statement}</p>
                  <div className="svc-ledger__meta">
                    <span>Posed {dateLabel(h.posed_week) ?? h.posed_week}</span>
                    <span>{h.horizon_week ? `Horizon ${dateLabel(h.horizon_week) ?? h.horizon_week}` : 'No horizon yet'}</span>
                    <span>{h.updates} reading{h.updates === 1 ? '' : 's'}</span>
                    {h.latest && <Badge tone={h.latest === 'strengthened' ? 'supports' : h.latest === 'weakened' ? 'contradicts' : 'neutral'}>{DIRECTION_WORD[h.latest] ?? h.latest}</Badge>}
                    <RetireButton id={h.id} statement={h.statement} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="svc-section" aria-labelledby="svc-notebook">
          <details className="svc-more">
            <summary className="disclosure" id="svc-notebook">Notebook for the week ending {dateLabel(week) ?? week} ({rows.length} entries)</summary>
            <DeskNotebook weekEnd={week} currentWeek={currentWeek} weeks={weeks} rows={rows} />
          </details>
        </section>
      </div>
    </section>
  );
}
