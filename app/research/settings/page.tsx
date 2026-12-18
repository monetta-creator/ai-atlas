import Link from 'next/link';
import { adminGate } from '@/lib/admin-gate';
import { getNavCounts, getResearchPrefs, getResearchRunByDay, getResearchRuns, getSteeringNote } from '@/lib/data';
import { getPendingMigrations } from '@/lib/migrations';
import { dateLabel } from '@/lib/format';
import AddPaperForm from '@/components/AddPaperForm';
import PageTop from '@/components/PageTop';
import ResearchEnabledToggle from '@/components/ResearchEnabledToggle';
import ResearchEnginePanel from '@/components/ResearchEnginePanel';
import ApplyMigrationsButton from '@/components/research/ApplyMigrationsButton';
import SteeringForm from '@/components/research/SteeringForm';
import { Badge, Callout, DocSection } from '@/components/ui';

export const dynamic = 'force-dynamic';
// Hosts Run Now. One tick may write three papers before it can save any.
export const maxDuration = 300;
export const metadata = { title: 'Research settings · Halftone' };

const STATUS = {
  completed: { label: 'Done', tone: 'positive' },
  running: { label: 'Running', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'critical' },
} as const;

// Research settings (admin): what the brief looks for, whether it runs, and
// what the last runs did. There is nothing to review here.
export default async function ResearchSettingsPage() {
  const gate = await adminGate('/research/settings', 'Research settings');
  if (gate) return gate;
  const countsP = getNavCounts().catch(() => null);
  const [prefs, steering, today, runs, pending] = await Promise.all([
    getResearchPrefs(), getSteeringNote(), getResearchRunByDay(), getResearchRuns(10), getPendingMigrations().catch(() => [] as string[]),
  ]);

  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop pathname="/research/settings" label="Settings" viewer={{ admin: true, portal: true }} counts={await countsP}>
        {prefs.enabled ? 'Runs every weekday morning' : 'Paused'}
      </PageTop>

      {pending.length > 0 && (
        <Callout label="The database needs an update" icon="info">
          <p>{pending.length} change{pending.length === 1 ? '' : 's'} shipped with this version and not applied yet.</p>
          <ApplyMigrationsButton pending={pending} />
        </Callout>
      )}

      <DocSection title="What the brief covers"><SteeringForm initial={steering ?? ''} /></DocSection>

      <DocSection title="Who gets it by email">
        <p>Add people, pause them, or send yourself a test on <Link href="/newsletters/people">Newsletter People</Link>.</p>
      </DocSection>

      <DocSection title="The daily run">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <ResearchEnabledToggle enabled={prefs.enabled} />
          {today && today.notes.length > 0 && (
            <ul className="pp-points">{today.notes.slice(-8).map((n, i) => <li key={i}>{n}</li>)}</ul>
          )}
          <ResearchEnginePanel />
        </div>
      </DocSection>

      <DocSection title="Add a paper yourself">
        <p className="pp-line__meta" style={{ marginBottom: 'var(--space-3)' }}>It joins the library and search. It won&rsquo;t appear in the brief.</p>
        <AddPaperForm />
      </DocSection>

      <DocSection title="Recent runs">
        <div className="acct-table-wrap">
          <table className="acct-table">
            <thead><tr><th scope="col">Day</th><th scope="col">Result</th><th scope="col">New papers</th><th scope="col">Worth listing</th></tr></thead>
            <tbody>
              {runs.map((r) => {
                const s = STATUS[r.status as keyof typeof STATUS] ?? { label: r.status, tone: 'neutral' as const };
                return (
                  <tr key={r.id}>
                    <td>{dateLabel(r.triggered_at)}</td>
                    <td><Badge tone={s.tone}>{s.label}</Badge></td>
                    <td>{r.pulled_count.toLocaleString('en-US')}</td>
                    <td>{r.kept_count.toLocaleString('en-US')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DocSection>
    </section>
  );
}
