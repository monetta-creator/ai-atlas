'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { suggest } from '@/lib/capabilities/registry';
import { trigger, type Audience } from '@/lib/capabilities/types';
import { Icon } from '@/components/ui/icons';
import AskToolsSheet, { type ToolRow } from '@/components/ask/AskToolsSheet';
import { getEnhancePref, getEnhancePrefServer, setEnhancePref, subscribeEnhancePref } from '@/components/ask/enhance-pref';

// Dictation: the browser's speech recognition, where it exists. Minimal typings
// (lib.dom does not ship them); detection runs through useSyncExternalStore so
// the server render and hydration both say "unsupported".
interface SpeechResultLike { 0: { transcript: string }; isFinal: boolean; length: number }
interface SpeechEventLike { resultIndex: number; results: ArrayLike<SpeechResultLike> }
interface SpeechRec {
  continuous: boolean; interimResults: boolean; lang: string;
  onresult: ((e: SpeechEventLike) => void) | null; onend: (() => void) | null; onerror: (() => void) | null;
  start: () => void; stop: () => void;
}
type SpeechCtor = new () => SpeechRec;
const speechCtor = (): SpeechCtor | null => {
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const noopSubscribe = () => () => {};
const speechSupported = () => speechCtor() !== null;
// The phone layout (ask.css, <=760px): read in event handlers only, never in render.
const phoneLayout = () => window.matchMedia('(max-width: 760px)').matches;

// The pinned composer. Autosize is computed in the change handler from the
// event target (never a ref read in render); Enter sends, Shift+Enter breaks
// the line, and the house Cmd/Ctrl+Enter still works. On a phone (<=760px,
// 2026-11-17) the box is the chat-app composer: text on top, a "+" for the
// options sheet and the active-mode chips bottom left, mic and one round send
// button bottom right; the desktop's chip row and three buttons are hidden by
// CSS (.ask-desk / .ask-mob), so both layouts share one state. Since the 2026-08-21
// rework the admin chat ALWAYS researches (the old Deep research toggle is
// gone); the second toggle is Web search, for admin and portal keyholders
// (each search is budget-metered). Field Report (2026-09-28) is a third mode,
// same admin/portal-only availability: on, it replaces the normal send with a
// plan-then-run flow and hides Web search (a report always uses the web to
// fill gaps, so the standalone toggle would be redundant).
export default function AskComposer({
  streaming, onSend, onStop, researchMode,
  webAvailable, web, onToggleWeb,
  fieldReportAvailable, fieldReport, onToggleFieldReport,
  audience, enhanceAvailable, enhancing, onEnhance, seed, above,
}: {
  streaming: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  // true on the admin surface: every question runs the research loop.
  researchMode: boolean;
  webAvailable: boolean;
  web: boolean;
  onToggleWeb: () => void;
  fieldReportAvailable: boolean;
  fieldReport: boolean;
  onToggleFieldReport: () => void;
  // Smart bar: who the autocomplete lists for (null = none), Enhance (admin), a text to load, a node shown above the box.
  audience: Audience | null;
  enhanceAvailable: boolean;
  enhancing: boolean;
  onEnhance: (text: string, andSend: boolean) => void;
  seed: { id: number; text: string } | null;
  above?: ReactNode;
}) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [rec, setRec] = useState<SpeechRec | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const canDictate = useSyncExternalStore(noopSubscribe, speechSupported, () => false);
  const enhancePref = useSyncExternalStore(subscribeEnhancePref, getEnhancePref, getEnhancePrefServer);
  // What the phone's send button does: Enhance & send while the switch is on.
  const phoneEnhance = enhanceAvailable && !fieldReport && enhancePref;

  // A parent-supplied text (Enhance, Edit and rerun) replaces the box once per
  // seed: the derived-state pattern, setState during render keyed on the prop.
  const [seenSeed, setSeenSeed] = useState<number | null>(null);
  if (seed && seed.id !== seenSeed) {
    setSeenSeed(seed.id);
    setText(seed.text);
  }

  // Stop dictation if the composer unmounts mid-listen.
  useEffect(() => () => { rec?.stop(); }, [rec]);

  const listening = rec !== null;
  function toggleDictation() {
    if (rec) { rec.stop(); setRec(null); return; }
    const Ctor = speechCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.continuous = true;
    r.interimResults = true;
    r.lang = navigator.language || 'en-US';
    const base = text && !/\s$/.test(text) ? `${text} ` : text;
    r.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      setText(base + t.trimStart());
    };
    r.onend = () => setRec(null);
    r.onerror = () => setRec(null);
    try { r.start(); setRec(r); } catch { setRec(null); }
  }

  // Autocomplete: only while the box holds a lone "/word" or "@word".
  const items = audience && /^[/@][a-z0-9-]*$/i.test(text) && dismissed !== text ? suggest(text, audience) : [];
  const popOpen = items.length > 0;
  const activeIdx = Math.min(active, Math.max(0, items.length - 1));
  function insert(i: number) {
    const c = items[i];
    if (!c) return;
    setText(`${trigger(c)} `);
    setActive(0);
    document.getElementById('ask-composer-input')?.focus();
  }

  function submit() {
    const t = text.trim();
    if (!t || streaming) return;
    setText('');
    onSend(t);
  }

  function enhance(andSend: boolean) {
    const t = text.trim();
    if (!t || streaming || enhancing) return;
    if (rec) { rec.stop(); setRec(null); }
    if (andSend) setText('');
    onEnhance(t, andSend);
  }

  function phoneSend() {
    if (phoneEnhance) enhance(true);
    else submit();
  }

  const freshNote = ' Recent-events questions still search the web automatically.';
  const hint = fieldReport
    ? 'Halftone drafts a research plan first. You edit it, pick Brief or Full, and it runs in the background.'
    : researchMode
      ? web
        ? 'Halftone researches its records, then the web, before answering. Sources are listed under the answer.'
        : `Halftone researches its records in rounds before answering, which can take a minute.${freshNote}`
      : web
        ? 'Web search is on: the records stay primary, the web fills gaps, sources are listed under the answer.'
        : `Grounded in the Halftone records. Return sends, Shift-Return adds a line.${freshNote}`;

  // The phone sheet's switches: the same controls the desktop chip row shows.
  const toolRows: ToolRow[] = [];
  if (enhanceAvailable && !fieldReport) {
    toolRows.push({ key: 'enhance', label: 'Enhance before sending', note: 'Tidies the question and picks a model and plan, then sends', on: enhancePref, onToggle: () => setEnhancePref(!enhancePref) });
  }
  if (webAvailable && !fieldReport) {
    toolRows.push({ key: 'web', label: 'Web search', note: 'Live web search on top of the Halftone records', on: web, disabled: streaming, onToggle: onToggleWeb });
  }
  if (fieldReportAvailable) {
    toolRows.push({ key: 'field-report', label: 'Field Report', note: 'An editable research plan first, then a longer cited report with a PDF', on: fieldReport, disabled: streaming, onToggle: onToggleFieldReport });
  }

  return (
    <div className="ask-composer">
      {above}
      <div className="ask-composer-inner">
        {popOpen && (
          <ul className="ask-ac" role="listbox" id="ask-ac-list" aria-label="Skills and agents">
            {items.map((c, i) => (
              <li
                key={`${c.kind}-${c.slug}`}
                id={`ask-ac-${i}`}
                role="option"
                aria-selected={i === activeIdx}
                className="ask-ac-row"
                onMouseDown={(e) => { e.preventDefault(); insert(i); }}
                onMouseEnter={() => setActive(i)}
              >
                <span className="ask-ac-trig">{trigger(c)}</span>
                <span className="ask-ac-text">
                  <span className="ask-ac-title">{c.title}</span>
                  <span className="ask-ac-one">{c.oneLiner}</span>
                </span>
                <span className="ask-ac-use">{c.usage}</span>
              </li>
            ))}
          </ul>
        )}
        <textarea
          id="ask-composer-input"
          className="ask-input"
          rows={1}
          role="combobox"
          aria-label="Ask Halftone"
          aria-expanded={popOpen}
          aria-controls={popOpen ? 'ask-ac-list' : undefined}
          aria-activedescendant={popOpen ? `ask-ac-${activeIdx}` : undefined}
          aria-autocomplete="list"
          enterKeyHint="send"
          placeholder={fieldReport ? 'Ask for a Field Report. Halftone drafts a research plan first.' : audience ? 'Ask Halftone. Type / for skills, @ for agents.' : 'Ask Halftone anything it tracks'}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
            const el = e.currentTarget;
            el.style.height = 'auto';
            el.style.height = `${Math.min(220, el.scrollHeight)}px`;
          }}
          onKeyDown={(e) => {
            if (popOpen) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((activeIdx + 1) % items.length); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((activeIdx - 1 + items.length) % items.length); return; }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insert(activeIdx); return; }
              if (e.key === 'Escape') { e.preventDefault(); setDismissed(text); return; }
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              // The keyboard's send key does what the round button does.
              if (phoneLayout()) phoneSend();
              else submit();
            }
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="ask-bar">
          {/* Phones: "+" opens the options sheet; active modes show as chips. */}
          <div className="ask-composer-tools ask-mob">
            <button
              type="button"
              className="ask-plus"
              aria-label="Options"
              aria-haspopup="dialog"
              aria-expanded={toolsOpen}
              onClick={() => setToolsOpen(true)}
            >
              <Icon name="plus" />
            </button>
            {phoneEnhance && (
              <button type="button" className="ask-mode-chip" onClick={() => setEnhancePref(false)} aria-label="Turn off Enhance before sending">
                <Icon name="sparkles" size={14} /> Enhance <Icon name="x" size={12} />
              </button>
            )}
            {fieldReport && (
              <button type="button" className="ask-mode-chip" onClick={onToggleFieldReport} disabled={streaming} aria-label="Turn off Field Report">
                Field Report <Icon name="x" size={12} />
              </button>
            )}
            {webAvailable && web && !fieldReport && (
              <button type="button" className="ask-mode-chip" onClick={onToggleWeb} disabled={streaming} aria-label="Turn off Web search">
                <Icon name="globe" size={14} /> Web <Icon name="x" size={12} />
              </button>
            )}
          </div>
          {/* Desktop: the modes as toggle chips inside the box. */}
          <div className="ask-bar-modes ask-desk">
            {webAvailable && !fieldReport && (
              <button type="button" className="chip" aria-pressed={web} onClick={onToggleWeb} disabled={streaming} title="Add live web search on top of the Halftone records">
                <Icon name="globe" size={14} /> Web Search
              </button>
            )}
            {fieldReportAvailable && (
              <button type="button" className="chip" aria-pressed={fieldReport} onClick={onToggleFieldReport} disabled={streaming} title="Draft an editable research plan, then run a longer report with citations, a PDF, and a place in the Report Portal">
                <Icon name="doc" size={14} /> Field Report
              </button>
            )}
          </div>
          <span className="ask-bar-spacer" />
          {canDictate && !streaming && (
            <button
              type="button"
              className="ask-mic"
              aria-pressed={listening}
              aria-label={listening ? 'Stop dictation' : 'Dictate'}
              title={listening ? 'Stop dictation' : 'Dictate your question'}
              onClick={toggleDictation}
            >
              <svg className="icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.75" y="1.75" width="4.5" height="7.5" rx="2.25" /><path d="M3.25 7.5a4.75 4.75 0 0 0 9.5 0M8 12.25v2" /></svg>
            </button>
          )}
          {!streaming && enhanceAvailable && !fieldReport && (
            <>
              <button type="button" className="btn btn--plain btn--sm ask-desk" onClick={() => enhance(false)} disabled={!text.trim() || enhancing} title="Tidy the question and show the plan, without sending">
                <Icon name="sparkles" size={14} /> Enhance
              </button>
              <button type="button" className="btn btn--secondary btn--sm ask-desk" onClick={() => enhance(true)} disabled={!text.trim() || enhancing} title="Tidy the question, then send the cleaned version">
                {enhancing ? 'Enhancing…' : 'Enhance & Send'}
              </button>
            </>
          )}
          {streaming ? (
            <button type="button" className="ask-send" data-stop="" onClick={onStop} aria-label="Stop" title="Stop">
              <Icon name="stop" />
            </button>
          ) : (
            <>
              <button type="button" className="ask-send ask-desk" onClick={submit} disabled={!text.trim() || enhancing} aria-label="Send" title="Send (Return)">
                <Icon name="up" />
              </button>
              <button
                type="button"
                className="ask-send ask-mob"
                onClick={phoneSend}
                disabled={!text.trim() || enhancing}
                aria-label={phoneEnhance ? 'Enhance and send' : 'Send'}
                title={phoneEnhance ? 'Tidy the question, then send the cleaned version' : 'Send'}
              >
                {enhancing ? <span className="spinner" aria-hidden="true" /> : <Icon name="up" />}
              </button>
            </>
          )}
        </div>
      </div>
      <p className="ask-composer-hint">{hint}</p>
      {toolsOpen && (
        <AskToolsSheet
          rows={toolRows}
          action={enhanceAvailable && !fieldReport ? {
            label: 'Enhance without sending',
            note: text.trim() ? 'Puts the tidied question and its plan in the box to review first' : 'Type a question first',
            disabled: !text.trim() || enhancing || streaming,
            onRun: () => enhance(false),
          } : null}
          hint={hint}
          skillsTip={audience !== null}
          onClose={() => setToolsOpen(false)}
        />
      )}
    </div>
  );
}
