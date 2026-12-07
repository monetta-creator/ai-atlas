'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { retireHypothesisAction } from '@/lib/actions/savant-control';

// Withdraw a hypothesis from the ledger (a duplicate, or one no evidence can
// reach). Two clicks: the first asks, the second retires.
export default function RetireButton({ id, statement }: { id: string; statement: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  if (!asking) return <Button size="sm" variant="quiet" onClick={() => setAsking(true)} aria-label={`Retire: ${statement.slice(0, 80)}`}>Retire</Button>;
  return (
    <span className="svc-retire">
      <Button
        size="sm" variant="danger" loading={pending} disabled={pending}
        onClick={() => start(async () => {
          const r = await retireHypothesisAction(id, 'Retired from the control panel.');
          if (r.ok) router.refresh(); else setErr(r.error);
        })}
      >
        Confirm Retire
      </Button>
      <Button size="sm" variant="quiet" onClick={() => { setAsking(false); setErr(null); }} disabled={pending}>Cancel</Button>
      {err && <span className="svc-bad">{err}</span>}
    </span>
  );
}
