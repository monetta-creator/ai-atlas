'use client';

import { useState, useTransition } from 'react';
import {
  createAccountAction, resetAccountAction, revokeAccountSessionsAction, revokeAllSessionsAction,
  setAccountDisabledAction, unlockAccountAction, type AdminResult, type SetupLinkResult,
} from '@/lib/actions/accounts';
import type { AccountListRow } from '@/lib/data/accounts';
import { dateLabel, timeAgo } from '@/lib/format';

type LinkResult = SetupLinkResult | { ok: false; error: string };
type Confirm = { id: string; kind: 'reset' | 'disable' } | { id: 'all'; kind: 'all' } | null;

function SetupLinkPanel({ r, onDone }: { r: SetupLinkResult; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(r.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="acct-linkpanel" role="status">
      <p className="acct-text" style={{ marginBottom: 8 }}>
        Send this link to {r.name} yourself, by work email or chat. It works once and expires {dateLabel(r.expiresAt)}.
        Anyone holding it can set up this account, so send it only to them.
      </p>
      <div className="acct-key">
        <input className="input" readOnly value={r.link} aria-label="Setup link" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn btn--ghost btn--sm" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" className="btn btn--primary btn--sm" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}

function statusOf(a: AccountListRow): { label: string; note: string | null } {
  if (a.status === 'invited') {
    const live = a.setupLinkExpiresAt && new Date(a.setupLinkExpiresAt).getTime() > Date.now();
    return { label: 'Invited', note: live ? `link expires ${dateLabel(a.setupLinkExpiresAt)}` : 'link expired' };
  }
  return { label: a.status === 'active' ? 'Active' : 'Disabled', note: null };
}

export default function PeoplePanel({ accounts }: { accounts: AccountListRow[] }) {
  const [pending, start] = useTransition();
  const [link, setLink] = useState<SetupLinkResult | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [note, setNote] = useState<Record<string, { ok: boolean; text: string }>>({});

  function say(id: string, r: AdminResult | LinkResult) {
    if (!r.ok) setNote((n) => ({ ...n, [id]: { ok: false, text: r.error } }));
    else if ('link' in r) setNote((n) => ({ ...n, [id]: { ok: true, text: 'New setup link ready above.' } }));
    else setNote((n) => ({ ...n, [id]: { ok: true, text: r.message ?? 'Done.' } }));
  }

  function add(fd: FormData, form: HTMLFormElement) {
    setAddError(null);
    start(async () => {
      const r = await createAccountAction(fd);
      if (r.ok) {
        setLink(r);
        form.reset();
      } else {
        setAddError(r.error);
      }
    });
  }

  function run(id: string, fn: () => Promise<AdminResult | LinkResult>) {
    setConfirm(null);
    setNote((n) => ({ ...n, [id]: { ok: true, text: 'Working...' } }));
    start(async () => {
      const r = await fn();
      if (r.ok && 'link' in r) setLink(r);
      say(id, r);
    });
  }

  return (
    <div className="acct-people">
      <form
        className="acct-add"
        onSubmit={(e) => {
          e.preventDefault();
          add(new FormData(e.currentTarget), e.currentTarget);
        }}
      >
        <div className="field">
          <label htmlFor="pp-name">Name</label>
          <input id="pp-name" name="name" required className="input" autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="pp-email">Email</label>
          <input id="pp-email" name="email" type="email" required className="input" autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="pp-role">Role</label>
          <select id="pp-role" name="role" defaultValue="member" className="input">
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <button type="submit" className="btn btn--primary" disabled={pending}>Add person</button>
      </form>
      {addError && <p className="acct-error" role="alert" style={{ marginTop: 8 }}>{addError}</p>}
      {link && <SetupLinkPanel r={link} onDone={() => setLink(null)} />}

      <div style={{ marginTop: 18 }}>
        {accounts.length === 0 && <p className="acct-hint">No sign-in accounts yet.</p>}
        {accounts.map((a) => {
          const st = statusOf(a);
          const n = note[a.id];
          const asking = confirm && confirm.id === a.id ? confirm.kind : null;
          return (
            <div key={a.id} className="acct-person">
              <div className="acct-person-head">
                <span className="acct-person-name">{a.name}</span>
                <span className="acct-hint">{a.email}</span>
                <span className="acct-tag">{a.role === 'admin' ? 'Admin' : 'Member'}</span>
                <span className={`acct-tag${a.status === 'active' ? ' acct-tag--ok' : a.status === 'disabled' ? ' acct-tag--warn' : ''}`}>{st.label}</span>
                {st.note && <span className="acct-hint">{st.note}</span>}
                {a.locked && <span className="acct-tag acct-tag--warn">Locked</span>}
              </div>
              <div className="acct-person-meta">
                <span>last sign-in {a.lastLoginAt ? timeAgo(a.lastLoginAt) : 'never'}</span>
                <span>{a.liveSessions} live session{a.liveSessions === 1 ? '' : 's'}</span>
                {a.status === 'active' && <span>{a.recoveryLeft} recovery code{a.recoveryLeft === 1 ? '' : 's'} left</span>}
                {a.role === 'member' && (
                  <span>{a.keyRevoked || !a.keyExpiresAt ? 'access revoked' : `access until ${dateLabel(a.keyExpiresAt)}`}</span>
                )}
              </div>
              <div className="acct-actions">
                <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => setConfirm({ id: a.id, kind: 'reset' })}>New setup link</button>
                {a.status === 'disabled' ? (
                  <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(a.id, () => setAccountDisabledAction(a.id, false))}>Enable</button>
                ) : (
                  <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => setConfirm({ id: a.id, kind: 'disable' })}>Disable</button>
                )}
                <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(a.id, () => revokeAccountSessionsAction(a.id))}>Sign out everywhere</button>
                {a.locked && (
                  <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(a.id, () => unlockAccountAction(a.id))}>Unlock</button>
                )}
              </div>
              {asking === 'reset' && (
                <div className="acct-confirm">
                  This signs them out and clears their password, authenticator and recovery codes. Do it only after confirming who is asking.
                  <div className="acct-actions">
                    <button type="button" className="btn btn--danger btn--sm" disabled={pending} onClick={() => run(a.id, () => resetAccountAction(a.id))}>Yes, make a new link</button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirm(null)}>Cancel</button>
                  </div>
                </div>
              )}
              {asking === 'disable' && (
                <div className="acct-confirm">
                  This signs {a.name} out everywhere and blocks sign-in until you enable the account again.
                  <div className="acct-actions">
                    <button type="button" className="btn btn--danger btn--sm" disabled={pending} onClick={() => run(a.id, () => setAccountDisabledAction(a.id, true))}>Yes, disable</button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirm(null)}>Cancel</button>
                  </div>
                </div>
              )}
              {n && <p className={n.ok ? 'acct-ok' : 'acct-error'} role={n.ok ? 'status' : 'alert'} style={{ marginTop: 6 }}>{n.text}</p>}
            </div>
          );
        })}
      </div>

      <div className="acct-person">
        {confirm?.kind === 'all' ? (
          <div className="acct-confirm" style={{ marginTop: 0 }}>
            This signs out every account, except your own session.
            <div className="acct-actions">
              <button type="button" className="btn btn--danger btn--sm" disabled={pending} onClick={() => run('all', () => revokeAllSessionsAction())}>Yes, sign everyone out</button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirm(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => setConfirm({ id: 'all', kind: 'all' })}>Sign out every account</button>
        )}
        {note.all && <p className={note.all.ok ? 'acct-ok' : 'acct-error'} role={note.all.ok ? 'status' : 'alert'} style={{ marginTop: 6 }}>{note.all.text}</p>}
      </div>
    </div>
  );
}
