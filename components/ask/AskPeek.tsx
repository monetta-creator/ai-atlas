'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PeekKind, PeekPayload } from '@/lib/ask/search';
import AskDoc, { type DocHighlight } from '@/components/ask/AskDoc';
import { Icon, type IconName } from '@/components/ui/icons';
import { Dir, type Direction } from '@/components/ui/data';

// The citation peek, drawn as the window's inspector (Native, 2026-12-06): the
// cited record beside the conversation, opened from a citation chip, the
// receipts one click away. The panel leans OUTWARD for guests: the primary
// action is the original source, with the Atlas page secondary. Admin and
// portal readers additionally get the document viewer (AskDoc): the retained
// article text opens in place of the record, with the question's terms
// highlighted. One instance serves every width: a column of the chat on wide
// windows, a panel over it on narrow ones (ask.css).

const KIND_ICON: Partial<Record<PeekKind, IconName>> = {
  claim: 'claim', bridge: 'bridge', signal: 'signal', paper: 'paper', stance: 'map', question: 'question',
  concept: 'bulb', report: 'doc', thread: 'layers', history: 'clock',
};
const KIND_WORD: Partial<Record<PeekKind, string>> = {
  claim: 'Claim', bridge: 'Bridge', signal: 'Signal', paper: 'Paper', stance: 'Stance', question: 'Question',
  concept: 'Concept', report: 'Report', thread: 'Research thread', history: 'Company record',
};

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="insp-section">
      <h3>{label}</h3>
      <p className="insp-text" style={{ whiteSpace: 'pre-wrap' }}>{children}</p>
    </section>
  );
}

export default function AskPeek({
  peek, onClose, canReadDoc, docOpen, onDocOpen, highlight,
}: {
  peek: { kind: PeekKind; id: string };
  onClose: () => void;
  canReadDoc: boolean;
  docOpen: boolean;
  onDocOpen: (open: boolean) => void;
  highlight: DocHighlight;
}) {
  // Loading is DERIVED, not set: state carries the request key it belongs to,
  // so a stale result reads as loading and no setState runs synchronously in
  // the effect body (React Compiler rule).
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; payload: PeekPayload | null; failed: boolean } | null>(null);
  const key = `${peek.kind}:${peek.id}:${attempt}`;

  useEffect(() => {
    const ac = new AbortController();
    let live = true;
    fetch(`/api/ask/peek?kind=${encodeURIComponent(peek.kind)}&id=${encodeURIComponent(peek.id)}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((payload: PeekPayload) => { if (live) setResult({ key, payload, failed: false }); })
      .catch((e: Error) => { if (live && e.name !== 'AbortError') setResult({ key, payload: null, failed: true }); });
    return () => { live = false; ac.abort(); };
  }, [key, peek.kind, peek.id]);

  const current = result && result.key === key ? result : null;
  const data = current?.payload ?? null;
  const status: 'loading' | 'error' | 'done' = !current ? 'loading' : current.failed ? 'error' : 'done';

  if (docOpen && peek.kind === 'signal') {
    return (
      <aside className="ask-peek ask-peek--doc" aria-label="Retained text">
        <AskDoc
          signalId={peek.id}
          highlight={highlight}
          onBack={() => onDocOpen(false)}
          onClose={onClose}
        />
      </aside>
    );
  }

  const kindWord = KIND_WORD[peek.kind] ?? 'Record';
  return (
    <aside className="ask-peek" aria-label={`${kindWord} inspector`}>
      <header className="inspector__head">
        <span className="inspector__tile" key={`${peek.kind}:${peek.id}`}><Icon name={KIND_ICON[peek.kind] ?? 'doc'} /></span>
        <div style={{ minWidth: 0 }}>
          <div className="inspector__kind">{data?.kind === 'report' ? (data.section ?? 'Report') : kindWord}</div>
          {data?.code ? <div className="inspector__code">{data.code}</div> : data?.subtitle ? <div className="inspector__sub">{data.subtitle}</div> : null}
        </div>
        <button type="button" className="btn btn--icon" onClick={onClose} aria-label="Close inspector" title="Close (Esc)">
          <Icon name="x" />
        </button>
      </header>
      <div className="inspector__body">

      {status === 'loading' && (
        <p className="insp-loading"><span className="spinner" aria-hidden="true" /> Opening {kindWord.toLowerCase()} {peek.id.length < 12 ? peek.id : ''}</p>
      )}
      {status === 'error' && (
        <div className="insp-section">
          <p className="insp-text">This record could not be opened. It may have been archived, or the connection dropped.</p>
          <div><button type="button" className="btn btn--sm" onClick={() => setAttempt((a) => a + 1)}><Icon name="retry" size={14} /> Try Again</button></div>
        </div>
      )}

      {status === 'done' && data && (
        <>
          <h2 className="insp-title">{data.title}</h2>

          {data.kind === 'signal' && data.source?.url && (
            <div>
              <p className="insp-meta">{[data.source.outlet ?? data.source.title, data.source.published_on].filter(Boolean).join(' · ')}</p>
              <a className="btn btn--primary insp-wide" href={data.source.url} target="_blank" rel="noopener noreferrer">
                Open the Source <Icon name="open" size={14} />
              </a>
            </div>
          )}

          {data.kind === 'signal' && canReadDoc && (
            <button type="button" className="btn insp-wide" onClick={() => onDocOpen(true)}>
              <Icon name="doc" size={14} /> Read the Retained Text
            </button>
          )}

          {data.kind === 'history' && data.source?.url && (
            <div>
              <p className="insp-meta">{[data.source.outlet ?? data.source.title, data.source.published_on].filter(Boolean).join(' · ')}</p>
              <a className="btn btn--primary insp-wide" href={data.source.url} target="_blank" rel="noopener noreferrer">
                Open the Article <Icon name="open" size={14} />
              </a>
            </div>
          )}

          {data.kind === 'paper' && data.source?.url && (
            <div>
              <p className="insp-meta">{[data.source.title, data.source.published_on].filter(Boolean).join(' · ')}</p>
              <a className="btn btn--primary insp-wide" href={data.source.url} target="_blank" rel="noopener noreferrer">
                Open the Paper <Icon name="open" size={14} />
              </a>
            </div>
          )}

          {data.kind === 'report' && data.passage && <Section label="Passage">{data.passage}</Section>}
          {data.body && <Section label="Summary">{data.body}</Section>}
          {data.finding.map((f) => (
            <Section key={f.label} label={f.label}>{f.value}</Section>
          ))}
          {data.brief?.what_happened && <Section label="What happened">{data.brief.what_happened}</Section>}
          {data.brief?.why_it_matters && <Section label="Why it matters">{data.brief.why_it_matters}</Section>}
          {data.brief?.whats_contested && <Section label="What is contested">{data.brief.whats_contested}</Section>}
          {data.counterpoint && <Section label="The other read">{data.counterpoint}</Section>}
          {data.test && (
            <Section label={data.kind === 'stance' ? 'What would move off it' : 'Falsifying test'}>
              {data.test}
            </Section>
          )}

          {data.evidence.length > 0 && (
            <section className="insp-section">
              <h3>Evidence</h3>
              <ul className="insp-ev">
                {data.evidence.map((e, i) => (
                  <li key={i}>
                    <Dir direction={(['supports', 'contradicts'].includes(e.direction) ? e.direction : 'neutral') as Direction} />
                    <p className="insp-text">{e.excerpt}</p>
                    {e.source_url && (
                      <a className="insp-link" href={e.source_url} target="_blank" rel="noopener noreferrer">
                        {e.outlet ?? 'Source'} <Icon name="open" size={12} />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.signals.length > 0 && (
            <section className="insp-section">
              <h3>Touching signals</h3>
              <div className="insp-list">
                {data.signals.map((s) => (
                  <Link key={s.id} href={`/signals/${s.id}`} prefetch={false} className="row">
                    <Icon name="signal" size={14} />
                    <span className="row__main"><span className="row__title">{s.title}</span>{s.published_on && <span className="row__meta">{s.published_on}</span>}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {data.members.length > 0 && (
            <section className="insp-section">
              <h3>Papers in this thread</h3>
              <div className="insp-list">
                {data.members.map((m) => (
                  <Link key={m.id} href={`/research/${m.id}`} prefetch={false} className="row">
                    <Icon name="paper" size={14} />
                    <span className="row__main"><span className="row__title">{m.title}</span>{m.relation && <span className="row__meta">{m.relation}</span>}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {data.stances.length > 0 && (
            <Section label="Stances">
              {data.stances.map((s) => `${s.code}: ${s.title}`).join('\n')}
            </Section>
          )}
          {data.prerequisites.length > 0 && (
            <Section label="Understand first">
              {data.prerequisites.map((c) => c.name).join(', ')}
            </Section>
          )}
          {data.builds_toward.length > 0 && (
            <Section label="Builds toward">
              {data.builds_toward.map((c) => c.name).join(', ')}
            </Section>
          )}

          {data.kind !== 'history' && (
            <Link
              className={data.kind === 'signal' && data.source?.url ? 'btn insp-wide' : 'btn btn--primary insp-wide'}
              href={data.internal}
              prefetch={false}
            >
              {data.kind === 'report' ? 'Open in the Report' : 'Open in the Atlas'} <Icon name="arrowR" size={14} />
            </Link>
          )}
        </>
      )}
      </div>
    </aside>
  );
}
