import Link from 'next/link';
import { enterAsGuest, logout } from './actions';
import { getSession, getIdleSession } from '@/lib/accounts/server';
import { legacyAdminAllowed } from '@/lib/auth';
import { safeNext } from '@/lib/accounts/core';
import { LegacyAdminForm, ResumeForm, SignInForm } from '@/components/accounts/SignInForms';
import { ATLAS_ONE_LINER } from '@/lib/brand';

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
    <main className="min-h-screen flex items-center justify-center px-6">
      <div style={{ width: '100%', maxWidth: 380 }}>
        <div className="text-center" style={{ marginBottom: 28 }}>
          <span
            className="mark"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 680,
              fontSize: 22,
              letterSpacing: '-0.02em',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              color: 'var(--ink)',
            }}
          >
            <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4">
              <circle cx="10" cy="10" r="8" />
              <circle cx="10" cy="10" r="3.4" />
              <path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4" strokeLinecap="round" />
            </svg>
            The AI Atlas
          </span>
          <p className="lede" style={{ fontSize: 14.5, marginTop: 12 }}>
            {ATLAS_ONE_LINER}
          </p>
        </div>

        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius)',
            padding: 24,
            boxShadow: '0 1px 2px rgba(15,23,42,.04), 0 12px 36px rgba(15,23,42,.08)',
          }}
        >
          {session ? (
            <div className="acct-form">
              <p className="acct-text" style={{ margin: 0 }}>
                Signed in as <strong>{session.name}</strong> ({session.email})
              </p>
              <div className="acct-row">
                <Link href={next} className="btn btn--primary">Continue</Link>
                <Link href="/account" className="btn btn--ghost">Your account</Link>
              </div>
              <form action={logout}>
                <button type="submit" className="acct-linkbtn">Sign out</button>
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
                <button type="submit" className="acct-linkbtn">Sign out</button>
              </form>
            </div>
          ) : (
            <>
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

          <div className="flex items-center gap-3" style={{ margin: '20px 0' }}>
            <div style={{ height: 1, flex: 1, background: 'var(--line)' }} />
            <span style={{ color: 'var(--faint-ink)', fontSize: 12 }}>or</span>
            <div style={{ height: 1, flex: 1, background: 'var(--line)' }} />
          </div>

          <form action={enterAsGuest}>
            <button type="submit" className="btn btn--ghost" style={{ width: '100%', justifyContent: 'center' }}>
              Enter as Guest
            </button>
          </form>

          <p
            className="text-center"
            style={{ color: 'var(--faint-ink)', fontSize: 11.5, lineHeight: 1.5, marginTop: 16 }}
          >
            Guest opens the share view: the public map with the personal layer hidden.
          </p>
          <p
            className="text-center"
            style={{ color: 'var(--faint-ink)', fontSize: 11.5, lineHeight: 1.5, marginTop: 8 }}
          >
            The site itself is public and needs no login. An access key unlocks Ask and the key-gated
            data exports.
          </p>
        </div>

        <p className="text-center" style={{ marginTop: 20, fontSize: 12 }}>
          <Link href="/about" style={{ color: 'var(--dim)' }} className="hover:underline">
            About the AI Atlas →
          </Link>
        </p>
      </div>
    </main>
  );
}
