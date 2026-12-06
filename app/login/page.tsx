import Link from 'next/link';
import { enterAsGuest, logout } from './actions';
import { getSession, getIdleSession } from '@/lib/accounts/server';
import { legacyAdminAllowed } from '@/lib/auth';
import { safeNext } from '@/lib/accounts/core';
import { LegacyAdminForm, ResumeForm, SignInForm } from '@/components/accounts/SignInForms';
import { ATLAS_ONE_LINER } from '@/lib/brand';
import { Icon } from '@/components/ui/icons';
import AccessKeyForm from '@/components/accounts/AccessKeyForm';

export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  '1': 'Incorrect password.',
  robot: 'The robot check did not finish. Try again.',
  locked: 'Too many attempts. Wait 15 minutes and try again.',
  closed: 'The shared maintainer password is retired. Sign in with your account.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next: nextRaw } = await searchParams;
  const next = safeNext(nextRaw);
  const message = error ? ERRORS[error] ?? null : null;
  const session = await getSession();
  const idle = session ? null : await getIdleSession();
  const legacy = !session && !idle && (await legacyAdminAllowed());

  return (
    <main className="acct-screen">
      <div className="acct-sheet">
        <header className="acct-brand">
          <span className="acct-mark" aria-hidden="true"><Icon name="globe" /></span>
          <h1>The AI Atlas</h1>
          <p>{ATLAS_ONE_LINER}</p>
        </header>

        <div className="acct-card">
          {session ? (
            <div className="acct-form">
              <p className="acct-text" style={{ margin: 0 }}>
                Signed in as <strong>{session.name}</strong> ({session.email})
              </p>
              <div className="acct-row">
                <Link href={next} className="btn btn--primary">Continue</Link>
                <Link href="/account" className="btn">Your Account</Link>
              </div>
              <form action={logout}>
                <button type="submit" className="acct-linkbtn">Sign Out</button>
              </form>
            </div>
          ) : idle ? (
            <div className="acct-form">
              <p className="acct-text" style={{ margin: 0 }}>
                Welcome back, {idle.name}. For your security, enter your password to continue.
              </p>
              <ResumeForm next={next} />
              <form action={logout} className="acct-center">
                <span className="acct-hint">Not you? </span>
                <button type="submit" className="acct-linkbtn">Sign Out</button>
              </form>
            </div>
          ) : (
            <>
              <h2 className="acct-title">Sign in</h2>
              {message && <p className="acct-error" role="alert" style={{ marginBottom: 12 }}>{message}</p>}
              <SignInForm next={next} />
              {legacy && (
                <details className="acct-details">
                  <summary>Maintainer password (only until the first admin account is set up)</summary>
                  <LegacyAdminForm />
                </details>
              )}
            </>
          )}
        </div>

        {!session && (
          <div className="acct-alt">
            <details className="acct-disclosure">
              <summary>Use an Access Key</summary>
              <div className="acct-card"><AccessKeyForm next={next} /></div>
            </details>
            <form action={enterAsGuest}>
              <button type="submit" className="btn btn--quiet">Continue as Guest</button>
            </form>
            <p className="acct-hint">Guests see the public share view, with the personal layer hidden.</p>
          </div>
        )}

        <p className="acct-foot"><Link href="/about">About the AI Atlas</Link></p>
      </div>
    </main>
  );
}
