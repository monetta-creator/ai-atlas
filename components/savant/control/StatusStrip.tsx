'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Progress, Switch } from '@/components/ui';
import { fmtUsd } from '@/lib/savant/control';
import { setSavantSwitchAction } from '@/lib/actions/savant-control';

// The top of the Savant control panel: on or off, when it runs next, what
// this issue week has spent against the cap, and the email switch. The two
// switches save on their own (no Save button), like a Mac settings pane.
export default function StatusStrip({ enabled, emailEnabled, spent, cap, schedule }: {
  enabled: boolean;
  emailEnabled: boolean;
  spent: number;
  cap: number;
  schedule: { label: string; when: string; rel: string }[];
}) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [mail, setMail] = useState(emailEnabled);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const flip = (key: 'enabled' | 'email', v: boolean) => {
    if (key === 'enabled') setOn(v); else setMail(v);
    setErr(null);
    start(async () => {
      try {
        const r = await setSavantSwitchAction(key, v);
        if (!r.ok) throw new Error(r.error);
        router.refresh();
      } catch (e) {
        if (key === 'enabled') setOn(!v); else setMail(!v);
        setErr(e instanceof Error ? e.message : 'The change did not save.');
      }
    });
  };
  const pct = cap > 0 ? Math.min(100, (spent / cap) * 100) : 0;
  return (
    <div className="svc-status">
      <div className="svc-status__cell">
        <div className="svc-switchrow">
          <Switch label="Savant runs on schedule" checked={on} onChange={(v) => flip('enabled', v)} disabled={pending} />
          <span className="svc-status__title">{on ? 'Running on schedule' : 'Paused'}</span>
        </div>
        <p className="svc-hint">{on ? 'The notebook, the Monday plan and the Friday issue run by themselves.' : 'The crons skip Savant until it is switched back on. Manual runs still work.'}</p>
      </div>
      <div className="svc-status__cell">
        <span className="svc-status__title">Next runs</span>
        <ul className="svc-sched">
          {schedule.map((s) => (
            <li key={s.label}><span>{s.label}</span><span className="svc-sched__when">{s.when}</span><span className="svc-sched__rel">{s.rel}</span></li>
          ))}
        </ul>
      </div>
      <div className="svc-status__cell">
        <span className="svc-status__title">This issue week</span>
        <Progress value={pct} label={`Spent ${fmtUsd(spent)} of ${fmtUsd(cap)}`} />
        <p className="svc-hint"><b className="num">{fmtUsd(spent)}</b> of <b className="num">{fmtUsd(cap)}</b> spent{spent >= cap ? ': at the cap, so remaining tasks fall back to plain renderings' : ''}.</p>
      </div>
      <div className="svc-status__cell">
        <div className="svc-switchrow">
          <Switch label="Email the issue on Fridays" checked={mail} onChange={(v) => flip('email', v)} disabled={pending} />
          <span className="svc-status__title">Friday email</span>
        </div>
        <p className="svc-hint">Sends to opted-in key holders. Needs a verified sending domain in Resend before anyone receives it.</p>
      </div>
      {err && <p className="svc-bad svc-status__err" role="alert">{err}</p>}
    </div>
  );
}
