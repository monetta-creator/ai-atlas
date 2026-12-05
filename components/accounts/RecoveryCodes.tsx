'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function RecoveryCodes({ codes, showContinue = false }: { codes: string[]; showContinue?: boolean }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = codes.join('\n') + '\n';

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ai-atlas-recovery-codes.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <h2 className="acct-title">Save your recovery codes</h2>
      <p className="acct-text">
        Each code signs you in once if you lose your phone. Keep them somewhere safe, like a password manager. They will
        not be shown again.
      </p>
      <div className="acct-codes">
        {codes.map((c) => <code key={c}>{c}</code>)}
      </div>
      <div className="acct-row">
        <button type="button" className="btn btn--ghost btn--sm" onClick={copy}>{copied ? 'Copied' : 'Copy all'}</button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={download}>Download .txt</button>
      </div>
      {showContinue && (
        <>
          <label className="acct-check">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            I saved these codes
          </label>
          {saved ? (
            <Link href="/" className="btn btn--primary acct-full">Continue</Link>
          ) : (
            <span className="btn btn--primary acct-full" aria-disabled="true" style={{ opacity: 0.5, cursor: 'not-allowed' }}>Continue</span>
          )}
        </>
      )}
    </div>
  );
}
