'use client';

import Link from 'next/link';
import { useState } from 'react';
import PortalUnlock from '@/components/datasets/PortalUnlock';
import type { RenewalState } from '@/components/portal/RenewalNotice';

// What a signed-out visitor sees where the chat box sits (2026-12-06, the chat
// home). Every answer is a live model call, so the chat is for people the
// maintainer invited: a member account signs in at /login (a link, never a
// redirect: corporate networks flag redirects to a sign-in page), and an
// access key still unlocks this browser through the inline panel. A lapsed
// key opens the key panel at once so its renewal notice shows.
export default function SignInPanel({ keyState }: { keyState?: RenewalState | null }) {
  const [keyOpen, setKeyOpen] = useState(Boolean(keyState));
  return (
    <div className="ask-signin">
      <p className="ask-signin-lede">
        Sign in to chat with Halftone. Every answer is a live model call, so the chat is open to invited people.
        The pages below stay open to everyone.
      </p>
      <div className="ask-signin-row">
        <Link id="ask-signin" href="/login?next=%2F" className="btn btn--primary">Sign In</Link>
        <button type="button" className="ask-signin-key" aria-expanded={keyOpen} onClick={() => setKeyOpen((v) => !v)}>
          {keyOpen ? 'Hide the access key form' : 'I have an access key'}
        </button>
      </div>
      {keyOpen && <div className="ask-signin-unlock"><PortalUnlock keyState={keyState} /></div>}
      {!keyOpen && (
        <p className="ask-signin-note">
          No account yet? <Link href="/datasets/request">Request access</Link>. The maintainer adds people by hand.
        </p>
      )}
    </div>
  );
}
