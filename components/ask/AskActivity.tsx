'use client';

import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui/icons';
import { activitySummary, currentStep, type Activity, type ActivityStep, type FoundRecord, type StepKind } from '@/lib/ask/activity';

// What an answer did, the way current chatbots show it (2026-12-06): while it
// works, a live line naming the current step, the model's reasoning as it
// streams, and the records its searches turn up; once it is done, one quiet
// disclosure ("Worked for 14s · 2 searches · 12 records") over the timeline.
// Data: lib/ask/activity.ts (the reducer), styles: ask.css `.ask-act*`.

const STEP_ICON: Record<StepKind, IconName> = {
  plan: 'sparkles', think: 'bulb', search: 'search', read: 'doc', web: 'globe',
  tool: 'wrench', view: 'chart', write: 'pencil', verify: 'checkCircle', note: 'info',
};
const FOUND_ICON: Record<string, IconName> = {
  claim: 'claim', bridge: 'bridge', stance: 'flag', question: 'question', concept: 'bulb',
  signal: 'signal', paper: 'paper', thread: 'flask', item: 'building', fact: 'building',
  report: 'doc', history: 'clock',
};
const FOUND_WORD: Record<string, string> = {
  claim: 'Claim', bridge: 'Bridge', stance: 'Stance', question: 'Question', concept: 'Concept',
  signal: 'Signal', paper: 'Paper', thread: 'Thread', item: 'Company item', fact: 'Company fact',
  report: 'Report', history: 'News item',
};

// Bold runs (**x**) in a thinking summary; everything else stays plain text.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  );
}

function Thinking({ text }: { text: string }) {
  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return <div className="ask-act__thought">{paras.map((p, i) => <p key={i}>{inline(p)}</p>)}</div>;
}

// Returns the click handler for a record, or null when it cannot be opened yet
// (a signal tag resolves only once the turn's tag map has arrived).
export type Opener = (f: FoundRecord) => (() => void) | null;

export function FoundChip({ f, opener }: { f: FoundRecord; opener?: Opener }) {
  const label = `${FOUND_WORD[f.kind] ?? 'Record'} ${f.id}`;
  const onOpen = opener?.(f) ?? null;
  const body = (
    <>
      <Icon name={FOUND_ICON[f.kind] ?? 'doc'} size={12} />
      <span className="ask-found__title">{f.title || label}</span>
    </>
  );
  return onOpen ? (
    <button type="button" className="ask-found" title={label} onClick={onOpen}>{body}</button>
  ) : (
    <span className="ask-found" title={label}>{body}</span>
  );
}

function Step({ s, live, thinking, opener }: { s: ActivityStep; live: boolean; thinking: string; opener?: Opener }) {
  const running = live && !s.done;
  return (
    <li className="ask-act__step" data-kind={s.kind} data-state={running ? 'running' : s.ok === false ? 'failed' : 'done'}>
      <span className="ask-act__icon" aria-hidden="true">
        {running ? <span className="spinner" /> : <Icon name={STEP_ICON[s.kind]} size={14} />}
      </span>
      <div className="ask-act__body">
        <p className="ask-act__text">{s.kind === 'think' ? (running ? 'Thinking' : 'Thought') : s.text}{s.ok === false ? ' (failed)' : ''}</p>
        {s.kind === 'think' && (s.thought || thinking) && <Thinking text={s.thought || thinking} />}
        {s.found && s.found.length > 0 && (
          <div className="ask-act__found">{s.found.map((f) => <FoundChip key={`${f.kind}:${f.id}`} f={f} opener={opener} />)}</div>
        )}
      </div>
    </li>
  );
}

function Timeline({ a, live, opener }: { a: Activity; live: boolean; opener?: Opener }) {
  // Each think step shows its own reasoning; a turn stored before steps
  // carried it shows the whole text under the first one.
  const firstThink = a.steps.some((s) => s.thought) ? -1 : a.steps.findIndex((s) => s.kind === 'think');
  return (
    <ol className="ask-act__steps">
      {a.steps.map((s, i) => (
        <Step key={i} s={s} live={live} thinking={i === firstThink ? a.thinking : ''} opener={opener} />
      ))}
    </ol>
  );
}

export default function AskActivity({ activity: a, live, answering, opener }: {
  activity: Activity;
  live: boolean;
  answering?: boolean; // live: answer text has started
  opener?: Opener;
}) {
  const [open, setOpen] = useState(false);

  if (!live) {
    return (
      <details className="ask-act">
        <summary className="disclosure">{activitySummary(a)}</summary>
        <Timeline a={a} live={false} opener={opener} />
      </details>
    );
  }

  const cur = currentStep(a);
  const label = answering ? 'Writing' : cur ? (cur.kind === 'think' ? 'Thinking' : cur.text) : 'Starting';
  const counts = [
    a.found.length ? `${a.found.length} record${a.found.length === 1 ? '' : 's'}` : '',
    a.webCount ? `${a.webCount} web page${a.webCount === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' · ');
  // While it thinks, the newest reasoning shows in a short rolling window.
  const thinkingLive = !answering && cur?.kind === 'think' ? (cur.thought || a.thinking) : '';
  const recent = a.found.slice(-6);

  return (
    <div className="ask-act" data-live="">
      <button type="button" className="ask-act__head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="ask-act__icon" aria-hidden="true"><span className="spinner" /></span>
        <span className="ask-act__label" aria-live="polite">{label}</span>
        {counts && <span className="ask-act__meta">{counts}</span>}
        <Icon name={open ? 'chevUp' : 'chevDown'} size={12} className="ask-act__chev" />
      </button>
      {thinkingLive && !open && (
        <div className="ask-act__peek" aria-hidden="true"><Thinking text={thinkingLive.slice(-600)} /></div>
      )}
      {!open && recent.length > 0 && !answering && (
        <div className="ask-act__found ask-act__found--live">
          {recent.map((f) => <FoundChip key={`${f.kind}:${f.id}`} f={f} />)}
          {a.found.length > recent.length && <span className="ask-act__more">+{a.found.length - recent.length}</span>}
        </div>
      )}
      {open && <Timeline a={a} live opener={opener} />}
    </div>
  );
}
