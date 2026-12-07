import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { getSession } from '@/lib/accounts/server';
import { isPortal } from '@/lib/auth';
import { accountKeyState, listAuthEvents, listLiveSessions, recoveryCodesLeft } from '@/lib/data/accounts';
import { dateLabel } from '@/lib/format';
import { eventWords, stamp } from '@/lib/accounts/labels';
import { ChangePasswordForm, RecoveryCodesForm, SignOutOthersForm } from '@/components/accounts/AccountForms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your account · The AI Atlas', robots: { index: false, follow: false } };

function keyValid(key: { expiresAt: string; revoked: boolean } | null): boolean {
  return Boolean(key && !key.revoked && new Date(key.expiresAt).getTime() > Date.now());
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams;
  const session = await getSession();

  if (!session) {
    // An access key signs a browser in as a member without an account: say so,
    // rather than "not signed in" under a sidebar that says Signed In.
    const keyOnly = await isPortal();
    return (
      <main className="flex items-center justify-center px-6" style={{ minHeight: '70vh' }}>
        <div className="acct-wrap">
          <div className="acct-card">
            {keyOnly ? (
              <>
                <p className="acct-title">You are using an access key.</p>
                <p className="acct-text">An access key opens the chat and the key-gated data, but it has no account page. Accounts (email, password and an authenticator app) are set up by the Atlas&apos;s admin.</p>
                <Link href="/" className="btn btn--primary acct-full">Back to Atlas</Link>
                <Link href="/login?next=/account" className="btn acct-full">Sign In With an Account</Link>
              </>
            ) : (
              <>
                <p className="acct-title">You are not signed in.</p>
                <Link href="/login?next=/account" className="btn btn--primary acct-full">Sign In</Link>
              </>
            )}
          </div>
        </div>
      </main>
    );
  }

  const [left, sessions, events, key] = await Promise.all([
    recoveryCodesLeft(session.accountId),
    listLiveSessions(session.accountId),
    listAuthEvents(15, session.accountId),
    session.role === 'member' ? accountKeyState(session.portalKeyId) : Promise.resolve(null),
  ]);

  const accessLine = session.role === 'member'
    ? keyValid(key)
      ? `Access valid until ${dateLabel(key!.expiresAt)}`
      : 'Access expired. Ask the maintainer to renew it.'
    : null;

  return (
    <section className="wrap acct-page" style={{ paddingTop: 32, paddingBottom: 100 }}>
      <h1 className="t-28" style={{ margin: 0 }}>Your account</h1>

      {notice === 'recovery' && (
        <p className="acct-notice" role="status">
          You signed in with a recovery code. You have {left} left. If your phone is lost, ask the maintainer to reset
          your authenticator, and generate new codes here.
        </p>
      )}

      <div className="acct-section">
        <div className="section-label">Who you are</div>
        <p className="acct-text" style={{ marginTop: 12, marginBottom: 4 }}>
          <strong style={{ color: 'var(--ink)' }}>{session.name}</strong> · {session.email}
        </p>
        <p className="acct-text" style={{ marginBottom: 0 }}>Role: {session.role === 'admin' ? 'Admin' : 'Member'}</p>
        {accessLine && <p className="acct-text" style={{ marginBottom: 0 }}>{accessLine}</p>}
      </div>

      <div className="acct-section">
        <div className="section-label">Change Password</div>
        <ChangePasswordForm />
      </div>

      <div className="acct-section">
        <div className="section-label">Recovery codes</div>
        <p className="acct-text" style={{ marginTop: 12, marginBottom: 0 }}>{left} unused recovery code{left === 1 ? '' : 's'}.</p>
        <RecoveryCodesForm />
      </div>

      <div className="acct-section">
        <div className="section-label">Sessions</div>
        <div className="acct-table-wrap">
          <table className="acct-table">
            <thead>
              <tr><th>Browser</th><th>IP</th><th>Signed in</th><th>Last active</th></tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td>
                    {(s.userAgent ?? 'Unknown').slice(0, 60)}
                    {s.id === session.sessionId && <> <span className="acct-tag acct-tag--ok">This browser</span></>}
                  </td>
                  <td className="acct-mono">{s.ip ?? '–'}</td>
                  <td className="acct-mono">{stamp(s.createdAt)}</td>
                  <td className="acct-mono">{stamp(s.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <SignOutOthersForm />
      </div>

      <div className="acct-section">
        <div className="section-label">Recent security activity</div>
        <div className="acct-table-wrap">
          <table className="acct-table">
            <thead>
              <tr><th>Time</th><th>What</th><th>Result</th><th>IP</th></tr>
            </thead>
            <tbody>
              {events.map((e, i) => (
                <tr key={`${e.at}-${i}`}>
                  <td className="acct-mono">{stamp(e.at)}</td>
                  <td>{eventWords(e.event, e.ok)}</td>
                  <td>{e.ok ? 'ok' : 'failed'}</td>
                  <td className="acct-mono">{e.ip ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form action={logout} style={{ marginTop: 32 }}>
        <button type="submit" className="btn btn--ghost">Sign Out</button>
      </form>
    </section>
  );
}
