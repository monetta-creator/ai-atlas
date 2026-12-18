'use client';

import { useState, useTransition } from 'react';
import {
  addNewsletterPersonAction, moveNewsletterPersonAction, removeNewsletterPersonAction, sendNewsletterTestAction,
  setNewsletterSubscriptionAction, type NewsletterActionResult, type NewsletterMove,
} from '@/lib/actions/newsletters';
import { Badge, Button, Checkbox, Empty, Field, Input, MenuButton, Switch } from '@/components/ui';
import { NEWSLETTERS, NEWSLETTER_KEYS } from '@/lib/newsletters/types';
import { plainError } from '@/lib/newsletters/core';
import type { NewsletterPerson } from '@/lib/data/newsletters';
import { dateLabel, timeAgo } from '@/lib/format';

type Note = { ok: boolean; text: string };
type Asking = { id: string; kind: 'remove' | 'resubscribe' } | null;

const STATUS = {
  active: { label: 'Active', tone: 'positive' },
  paused: { label: 'Paused', tone: 'warning' },
  unsubscribed: { label: 'Unsubscribed', tone: 'neutral' },
} as const;

function lastLine(p: NewsletterPerson): string {
  if (!p.last) return 'nothing sent yet';
  const what = `${p.last.is_test ? 'test of ' : ''}${NEWSLETTERS[p.last.newsletter].name}`;
  if (p.last.status === 'sent') return `last: ${what}, sent ${timeAgo(p.last.at)}`;
  if (p.last.status === 'sending') return `last: ${what}, sending`;
  return `last: ${what}, failed ${timeAgo(p.last.at)}. ${plainError(p.last.error)}`;
}

export default function NewslettersPanel({ people, canSend }: { people: NewsletterPerson[]; canSend: boolean }) {
  const [pending, start] = useTransition();
  const [addNote, setAddNote] = useState<Note | null>(null);
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const [asking, setAsking] = useState<Asking>(null);

  function run(id: string, working: string, fn: () => Promise<NewsletterActionResult>) {
    setAsking(null);
    setNotes((n) => ({ ...n, [id]: { ok: true, text: working } }));
    start(async () => {
      const r = await fn().catch(() => ({ ok: false, message: 'That did not go through. Reload the page and try again.' }));
      setNotes((n) => ({ ...n, [id]: { ok: r.ok, text: r.message } }));
    });
  }
  const move = (id: string, m: NewsletterMove) => run(id, 'Saving...', () => moveNewsletterPersonAction(id, m));

  return (
    <div className="acct-people">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form);
          setAddNote(null);
          start(async () => {
            const r = await addNewsletterPersonAction(fd).catch(() => ({ ok: false, message: 'That did not go through. Reload the page and try again.' }));
            setAddNote({ ok: r.ok, text: r.message });
            if (r.ok) form.reset();
          });
        }}
      >
        <div className="acct-add">
          <Field label="Email" htmlFor="nl-email"><Input id="nl-email" name="email" type="email" required autoComplete="off" /></Field>
          <Field label="Name (optional)" htmlFor="nl-name"><Input id="nl-name" name="name" maxLength={80} autoComplete="off" /></Field>
          <Button type="submit" variant="primary" disabled={pending}>Add Person</Button>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 'var(--space-3) 0 0' }}>
          <legend className="acct-hint" style={{ padding: 0, marginBottom: 'var(--space-1)' }}>They get</legend>
          <div className="acct-row" style={{ gap: 'var(--space-4)' }}>
            {NEWSLETTER_KEYS.map((k) => (
              <Checkbox key={k} id={`nl-add-${k}`} name={k} defaultChecked={k === 'preprint'} label={`${NEWSLETTERS[k].name} (${NEWSLETTERS[k].cadence})`} />
            ))}
          </div>
        </fieldset>
      </form>
      {addNote && <p className={addNote.ok ? 'acct-ok' : 'acct-error'} role={addNote.ok ? 'status' : 'alert'} style={{ marginTop: 'var(--space-2)' }}>{addNote.text}</p>}

      <div style={{ marginTop: 'var(--space-5)' }}>
        {people.length === 0 && (
          <Empty icon="envelope" title="No one gets Halftone email yet">Add yourself first, then use Send Test to see how an issue looks in your inbox.</Empty>
        )}
        {people.map((p) => {
          const who = p.name ?? p.email;
          const st = STATUS[p.status];
          const note = notes[p.id];
          const ask = asking?.id === p.id ? asking.kind : null;
          const left = p.status === 'unsubscribed';
          return (
            <div key={p.id} className="acct-person">
              <div className="acct-person-head">
                <span className="acct-person-name">{who}</span>
                {p.name && <span className="acct-hint">{p.email}</span>}
                <Badge tone={st.tone}>{st.label}</Badge>
              </div>
              <div className="acct-person-meta">
                {left && p.unsubscribed_at && <span>left {dateLabel(p.unsubscribed_at)}</span>}
                <span>{lastLine(p)}</span>
              </div>
              {!left && (
                <div className="acct-row" style={{ gap: 'var(--space-2) var(--space-5)', marginTop: 'var(--space-2)' }}>
                  {NEWSLETTER_KEYS.map((k) => {
                    const on = p.newsletters.includes(k);
                    return (
                      <span key={k} className="acct-row">
                        <Switch
                          checked={on}
                          disabled={pending}
                          label={`${NEWSLETTERS[k].name} for ${who}`}
                          onChange={(v) => run(p.id, 'Saving...', () => setNewsletterSubscriptionAction(p.id, k, v))}
                        />
                        <span aria-hidden="true" className="acct-text" style={{ margin: 0 }}>{NEWSLETTERS[k].name}</span>
                      </span>
                    );
                  })}
                </div>
              )}
              <div className="acct-actions">
                {!left && canSend && !pending && (
                  <MenuButton
                    label={`Send a test to ${who}`}
                    trigger="Send Test"
                    triggerClass="btn btn--secondary btn--sm"
                    entries={NEWSLETTER_KEYS.map((k) => ({
                      id: k,
                      label: `Latest ${NEWSLETTERS[k].name}`,
                      onSelect: () => run(p.id, `Sending the latest ${NEWSLETTERS[k].name}...`, () => sendNewsletterTestAction(p.id, k)),
                    }))}
                  />
                )}
                {!left && (!canSend || pending) && <Button size="sm" disabled title={canSend ? undefined : 'Email is not set up yet'}>Send Test</Button>}
                {p.status === 'active' && <Button size="sm" disabled={pending} onClick={() => move(p.id, 'pause')}>Pause</Button>}
                {p.status === 'paused' && <Button size="sm" disabled={pending} onClick={() => move(p.id, 'resume')}>Resume</Button>}
                {left && <Button size="sm" disabled={pending} onClick={() => setAsking({ id: p.id, kind: 'resubscribe' })}>Resubscribe</Button>}
                <Button size="sm" disabled={pending} onClick={() => setAsking({ id: p.id, kind: 'remove' })}>Remove</Button>
              </div>
              {ask === 'remove' && (
                <div className="acct-confirm">
                  {left
                    ? `This also forgets that ${who} unsubscribed, so nothing would stop the address from being added again.`
                    : `This takes ${who} off every newsletter and deletes their delivery history.`}
                  <div className="acct-actions">
                    <Button size="sm" variant="danger" disabled={pending} onClick={() => run(p.id, 'Removing...', () => removeNewsletterPersonAction(p.id))}>Yes, Remove</Button>
                    <Button size="sm" onClick={() => setAsking(null)}>Cancel</Button>
                  </div>
                </div>
              )}
              {ask === 'resubscribe' && (
                <div className="acct-confirm">
                  {who} asked to stop getting these. Only do this if they asked to come back.
                  <div className="acct-actions">
                    <Button size="sm" variant="danger" disabled={pending} onClick={() => move(p.id, 'resubscribe')}>Yes, Resubscribe</Button>
                    <Button size="sm" onClick={() => setAsking(null)}>Cancel</Button>
                  </div>
                </div>
              )}
              {note && <p className={note.ok ? 'acct-ok' : 'acct-error'} role={note.ok ? 'status' : 'alert'} style={{ marginTop: 'var(--space-2)' }}>{note.text}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
