'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { unlockPortalAction, type UnlockState } from '@/app/ask/actions';

// The access-key path on the sign-in sheet (/login): the same action and
// field names as the Data Portal's PortalUnlock (`key`, `next`), so a
// colleague with a key unlocks here and lands where they were going.
const INITIAL: UnlockState = { error: null };

export default function AccessKeyForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(unlockPortalAction, INITIAL);
  return (
    <form action={formAction} className="acct-form">
      <p className="acct-text" style={{ margin: 0 }}>
        Paste the access key you were sent. This browser stays unlocked until the key expires.
      </p>
      <div className="field">
        <label htmlFor="access-key">Access key</label>
        <input id="access-key" className="input" type="password" name="key" placeholder="Paste your key" autoComplete="off" required />
      </div>
      <input type="hidden" name="next" value={next} />
      {state.error && <p className="acct-error" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn--primary acct-full" disabled={pending}>
        {pending ? 'Checking...' : 'Unlock'}
      </button>
      <p className="acct-hint">
        No key yet? <Link href="/datasets/request" className="link">Request access</Link>.
      </p>
    </form>
  );
}
