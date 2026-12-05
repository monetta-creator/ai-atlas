'use client';

import { useEffect, useState } from 'react';
import { freshPowChallengeAction } from '@/lib/actions/signin';

// The invisible robot check: solve the server's SHA-256 challenge in the
// browser and ship the answer in a hidden field. Every submit spends the
// challenge, so a form passes its last action result as `resetKey` to get a
// fresh one after each attempt.

interface Solved { for: unknown; payload: string | null }

const BATCH = 600;

function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function solve(
  ch: { algorithm: string; challenge: string; salt: string; maxnumber: number; signature: string },
  cancelled: () => boolean
): Promise<string | null> {
  const enc = new TextEncoder();
  for (let start = 0; start <= ch.maxnumber; start += BATCH) {
    if (cancelled()) return null;
    const end = Math.min(start + BATCH - 1, ch.maxnumber);
    const jobs: Promise<ArrayBuffer>[] = [];
    for (let n = start; n <= end; n += 1) jobs.push(crypto.subtle.digest('SHA-256', enc.encode(ch.salt + String(n))));
    const out = await Promise.all(jobs);
    for (let i = 0; i < out.length; i += 1) {
      if (hex(out[i]) === ch.challenge) {
        return btoa(JSON.stringify({ algorithm: ch.algorithm, challenge: ch.challenge, salt: ch.salt, number: start + i, signature: ch.signature }));
      }
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  return null;
}

export default function PowField({ resetKey, onReady }: { resetKey?: unknown; onReady?: (ready: boolean) => void }) {
  const [solved, setSolved] = useState<Solved | null>(null);

  useEffect(() => {
    let dead = false;
    onReady?.(false);
    (async () => {
      let payload: string | null = null;
      try {
        const ch = await freshPowChallengeAction();
        payload = await solve(ch, () => dead);
      } catch {
        payload = null;
      }
      if (dead) return;
      setSolved({ for: resetKey, payload });
      onReady?.(payload !== null);
    })();
    return () => {
      dead = true;
    };
  }, [resetKey, onReady]);

  const current = solved && solved.for === resetKey ? solved : null;
  const text = !current ? 'Checking this browser...' : current.payload ? 'Browser check done.' : 'Browser check failed. Reload the page.';
  return (
    <>
      <input type="hidden" name="pow" value={current?.payload ?? ''} />
      <p className="acct-pow" aria-live="polite">{text}</p>
    </>
  );
}
