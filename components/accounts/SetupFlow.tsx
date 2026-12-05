'use client';

import { useEffect, useState, useTransition } from 'react';
import { setupCheckAction, setupPasswordAction, setupConfirmAction } from '@/lib/actions/signin';
import PasswordInput from './PasswordInput';
import RecoveryCodes from './RecoveryCodes';

type Step =
  | { kind: 'loading' }
  | { kind: 'error'; error: string }
  | { kind: 'password'; name: string; email: string }
  | { kind: 'authenticator'; qr: boolean[][]; setupKey: string; otpauth: string }
  | { kind: 'codes'; codes: string[] };

const NO_TOKEN = 'This page needs the setup link the maintainer sent you.';

function Qr({ qr }: { qr: boolean[][] }) {
  const size = qr.length;
  return (
    <svg className="acct-qr" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="QR code for your authenticator app">
      <rect width={size} height={size} fill="#fff" />
      {qr.flatMap((row, y) => row.map((on, x) => (on ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#000" /> : null)))}
    </svg>
  );
}

export default function SetupFlow() {
  // The token lives only in React state: out of the URL, storage and logs.
  const [token, setToken] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    const t = new URLSearchParams(location.hash.slice(1)).get('t');
    history.replaceState(null, '', location.pathname);
    if (!t) {
      Promise.resolve().then(() => setStep({ kind: 'error', error: NO_TOKEN }));
      return;
    }
    setupCheckAction(t).then((r) => {
      if (r.ok) {
        setToken(t);
        setStep({ kind: 'password', name: r.name, email: r.email });
      } else {
        setStep({ kind: 'error', error: r.error });
      }
    }).catch(() => setStep({ kind: 'error', error: 'Something went wrong. Reload the page.' }));
  }, []);

  function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError(null);
    start(async () => {
      const r = await setupPasswordAction(token, pw, confirm);
      if (r.ok) {
        setPw('');
        setConfirm('');
        setStep({ kind: 'authenticator', qr: r.qr, setupKey: r.setupKey, otpauth: r.otpauth });
      } else {
        setError(r.error);
      }
    });
  }

  function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError(null);
    start(async () => {
      const r = await setupConfirmAction(token, code);
      if (r.ok) {
        setCode('');
        setToken(null);
        setStep({ kind: 'codes', codes: r.recoveryCodes });
      } else {
        setError(r.error);
      }
    });
  }

  async function copyKey(k: string) {
    try {
      await navigator.clipboard.writeText(k.replace(/\s+/g, ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (step.kind === 'loading') return <p className="acct-text" style={{ margin: 0 }} aria-live="polite">Checking your setup link...</p>;
  if (step.kind === 'error') return <p className="acct-error" role="alert">{step.error}</p>;
  if (step.kind === 'codes') return <RecoveryCodes codes={step.codes} showContinue />;

  if (step.kind === 'password') {
    return (
      <form onSubmit={submitPassword} className="acct-form">
        <h1 className="acct-title">Hi {step.name}. Set up sign-in for {step.email}.</h1>
        <div className="field">
          <label htmlFor="setup-pw">Password</label>
          <PasswordInput id="setup-pw" autoComplete="new-password" value={pw} onChange={setPw} required />
        </div>
        <div className="field">
          <label htmlFor="setup-confirm">Confirm password</label>
          <PasswordInput id="setup-confirm" autoComplete="new-password" value={confirm} onChange={setConfirm} required />
        </div>
        <p className="acct-hint">
          At least 12 characters. A few unrelated words, or a password manager&apos;s generated password, works well. Any
          characters are allowed.
        </p>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn--primary acct-full" disabled={pending}>{pending ? 'Saving...' : 'Continue'}</button>
      </form>
    );
  }

  return (
    <form onSubmit={submitCode} className="acct-form">
      <p className="acct-text" style={{ margin: 0 }}>
        Open an authenticator app on your phone (Microsoft Authenticator, Google Authenticator, 1Password, or similar) and
        scan this code.
      </p>
      <Qr qr={step.qr} />
      <p className="acct-hint">Can&apos;t scan it? Enter this key:</p>
      <div className="acct-key">
        <span className="acct-mono">{step.setupKey}</span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => copyKey(step.setupKey)}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <a href={step.otpauth} className="acct-linkbtn">Open in an authenticator app on this phone</a>
      <div className="field">
        <label htmlFor="setup-code">6-digit code</label>
        <input id="setup-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className="input" placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      {error && <p className="acct-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn--primary acct-full" disabled={pending}>{pending ? 'Checking...' : 'Confirm'}</button>
    </form>
  );
}
