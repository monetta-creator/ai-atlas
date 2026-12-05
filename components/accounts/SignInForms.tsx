'use client';

import { useActionState, useCallback, useState } from 'react';
import Link from 'next/link';
import { signInPasswordAction, resumeSessionAction, signInCodeAction, type FormResult } from '@/lib/actions/signin';
import { loginAdmin } from '@/app/login/actions';
import PowField from './PowField';
import PasswordInput from './PasswordInput';

const INIT: FormResult = {};

export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signInPasswordAction, INIT);
  const [ready, setReady] = useState(false);
  const onReady = useCallback((r: boolean) => setReady(r), []);
  // Controlled, so React 19's reset after a failed attempt keeps the email
  // (only the password clears).
  const [email, setEmail] = useState('');
  return (
    <form action={action} className="acct-form">
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" autoFocus required className="input" placeholder="you@example.com"
          value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </div>
      <input type="hidden" name="next" value={next} />
      <PowField resetKey={state} onReady={onReady} />
      {state.error && <p className="acct-error" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn--primary acct-full" disabled={!ready || pending}>
        {pending ? 'Checking...' : 'Continue'}
      </button>
    </form>
  );
}

export function ResumeForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(resumeSessionAction, INIT);
  const [ready, setReady] = useState(false);
  const onReady = useCallback((r: boolean) => setReady(r), []);
  return (
    <form action={action} className="acct-form">
      <div className="field">
        <label htmlFor="resume-password">Password</label>
        <PasswordInput id="resume-password" name="password" autoComplete="current-password" required />
      </div>
      <input type="hidden" name="next" value={next} />
      <PowField resetKey={state} onReady={onReady} />
      {state.error && <p className="acct-error" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn--primary acct-full" disabled={!ready || pending}>
        {pending ? 'Checking...' : 'Continue'}
      </button>
    </form>
  );
}

export function LegacyAdminForm() {
  const [ready, setReady] = useState(false);
  const onReady = useCallback((r: boolean) => setReady(r), []);
  return (
    <form action={loginAdmin} className="acct-form">
      <div className="field">
        <label htmlFor="legacy-password">Maintainer password</label>
        <input id="legacy-password" name="password" type="password" autoComplete="current-password" className="input" />
      </div>
      <PowField onReady={onReady} />
      <button type="submit" className="btn btn--ghost acct-full" disabled={!ready}>
        Sign in with the maintainer password
      </button>
    </form>
  );
}

export function CodeForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signInCodeAction, INIT);
  const [mode, setMode] = useState<'code' | 'recovery'>('code');
  const recovery = mode === 'recovery';
  return (
    <form action={action} className="acct-form">
      <p className="acct-text" style={{ margin: 0 }}>
        {recovery ? 'Enter one of your saved recovery codes. Each works once.' : 'Enter the 6-digit code from your authenticator app.'}
      </p>
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="code">{recovery ? 'Recovery code' : 'Code'}</label>
        {recovery ? (
          <input key="recovery" id="code" name="code" type="text" autoComplete="off" autoFocus required className="input" placeholder="xxxxx-xxxxx-xxxxx-xxxxx-xxxxx" />
        ) : (
          <input key="code" id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus required className="input" placeholder="6-digit code" />
        )}
      </div>
      {state.error && <p className="acct-error" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn--primary acct-full" disabled={pending}>
        {pending ? 'Checking...' : 'Verify'}
      </button>
      <div className="acct-row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="acct-linkbtn" onClick={() => setMode(recovery ? 'code' : 'recovery')}>
          {recovery ? 'Use the authenticator app' : 'Use a recovery code instead'}
        </button>
        <Link href="/login" className="acct-linkbtn">Start over</Link>
      </div>
    </form>
  );
}
