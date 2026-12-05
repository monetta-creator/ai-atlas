import Link from 'next/link';
import { deriveKey, KEY_LABELS, safeNext, verifyPending } from '@/lib/accounts/core';
import { readPendingCookie } from '@/lib/auth';
import { CodeForm } from '@/components/accounts/SignInForms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Verify · The AI Atlas', robots: { index: false, follow: false } };

async function pendingValid(): Promise<boolean> {
  return verifyPending(deriveKey(process.env.AUTH_SECRET, KEY_LABELS.pending), await readPendingCookie(), Date.now()) !== null;
}

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const pending = await pendingValid();
  return (
    <main className="min-h-screen flex items-center justify-center px-6">
      <div className="acct-wrap">
        <div className="acct-card">
          {pending ? (
            <CodeForm next={safeNext(next)} />
          ) : (
            <div className="acct-form">
              <p className="acct-text" style={{ margin: 0 }}>That sign-in step expired.</p>
              <Link href="/login" className="btn btn--primary acct-full">Back to sign in</Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
