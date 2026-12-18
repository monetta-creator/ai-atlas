import type { Metadata } from 'next';
import { Icon } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Unsubscribe · The AI Atlas',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Where an email's Unsubscribe link lands. Opening it changes nothing; the
// button posts to /api/newsletters/unsubscribe. The page never looks the token
// up, so a wrong or old link reads exactly the same and reveals nothing.
export default async function UnsubscribePage({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { token: raw } = await params;
  const token = /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : '';
  const done = (await searchParams).done === '1';
  return (
    <main className="acct-screen">
      <div className="acct-sheet">
        <header className="acct-brand">
          <span className="acct-mark" aria-hidden="true"><Icon name="globe" /></span>
          <h1>{done ? 'You’re Unsubscribed' : 'Unsubscribe'}</h1>
          <p>{done ? 'No more newsletters from The AI Atlas.' : 'This stops every newsletter from The AI Atlas to your address.'}</p>
        </header>
        <div className="acct-card">
          {done ? (
            <p className="acct-text" style={{ margin: 0 }} role="status">
              Changed your mind? Ask the person who added you to subscribe you again.
            </p>
          ) : (
            <form className="acct-form" method="post" action={`/api/newsletters/unsubscribe?t=${token}`}>
              <input type="hidden" name="confirm" value="1" />
              <button type="submit" className="btn btn--primary acct-full">Unsubscribe</button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
