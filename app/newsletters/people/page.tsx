import { adminGate } from '@/lib/admin-gate';
import { getNavCounts } from '@/lib/data';
import { listNewsletterPeople, listNewsletterSends } from '@/lib/data/newsletters';
import { emailSetup, plainError } from '@/lib/newsletters/core';
import { NEWSLETTERS } from '@/lib/newsletters/types';
import { dateLabel, timeAgo } from '@/lib/format';
import PageTop from '@/components/PageTop';
import { Badge, Callout, DocSection } from '@/components/ui';
import NewslettersPanel from '@/components/newsletters/NewslettersPanel';

export const dynamic = 'force-dynamic';
// Hosts Send Test, which renders an issue and waits on the email service.
export const maxDuration = 60;
export const metadata = { title: 'Newsletter People · Halftone' };

const SEND_STATUS = {
  sent: { label: 'Sent', tone: 'positive' },
  sending: { label: 'Sending', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'critical' },
} as const;

// Who gets Halftone email (admin, migration 0090). The addresses are people's
// own, so nothing on this page is fetched before the gate passes.
export default async function NewsletterPeoplePage() {
  const gate = await adminGate('/newsletters/people', 'Newsletter People');
  if (gate) return gate;
  const countsP = getNavCounts().catch(() => null);
  const [people, sends] = await Promise.all([listNewsletterPeople(), listNewsletterSends(40)]);
  const counts = await countsP;
  const setup = emailSetup(process.env);
  const active = people.filter((p) => p.status === 'active' && p.newsletters.length > 0).length;

  return (
    <section className="wrap" style={{ paddingBottom: 100 }}>
      <PageTop pathname="/newsletters/people" label="Newsletter People" viewer={{ admin: true, portal: true }} counts={counts}>
        {active === 1 ? '1 person gets Halftone email' : `${active} people get Halftone email`}
      </PageTop>

      {!(setup.key && setup.domain) && (
        <Callout label={setup.key ? 'Only you can receive email right now' : 'Email is not set up yet'} icon="info">
          <p className="acct-text" style={{ margin: 0 }}>
            {!setup.key && 'Nothing is sent until RESEND_API_KEY is set in the hosting settings. '}
            {!setup.domain && 'To reach anyone besides the owner of the email account, verify a domain with the email service and set NEWSLETTER_FROM to an address on it. '}
            You can add people now; they start with the first issue after that.
          </p>
        </Callout>
      )}

      <DocSection title="People" count={people.length || undefined}>
        <NewslettersPanel people={people} canSend={setup.key} />
      </DocSection>

      <DocSection title="Recent deliveries">
        {sends.length === 0 ? (
          <p className="acct-hint">Nothing sent yet.</p>
        ) : (
          <div className="acct-table-wrap">
            <table className="acct-table">
              <thead><tr><th scope="col">When</th><th scope="col">Newsletter</th><th scope="col">Issue</th><th scope="col">To</th><th scope="col">Result</th></tr></thead>
              <tbody>
                {sends.map((s) => (
                  <tr key={s.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{timeAgo(s.at)}</td>
                    <td>{NEWSLETTERS[s.newsletter].name}{s.is_test ? ' (test)' : ''}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{dateLabel(s.issue_key) ?? s.issue_key}</td>
                    <td>{s.email}</td>
                    <td>
                      <Badge tone={SEND_STATUS[s.status].tone}>{SEND_STATUS[s.status].label}</Badge>
                      {s.status === 'failed' && <div className="acct-hint">{plainError(s.error)}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DocSection>
    </section>
  );
}
