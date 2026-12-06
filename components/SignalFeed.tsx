'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { SignalsPageResult, SignalLens, Signal } from '@/lib/types';
import { getSignalsFeedAction } from '@/lib/actions';
import {
  SIGNAL_LENS_SLUGS, SIGNAL_LENS_LABEL, SIGNIFICANCE_LABEL, dateLabel, signalLensColor, significanceTextColor, touchHref,
} from '@/lib/format';
import { ButtonLink, Empty, Icon, Inspector, Spinner } from '@/components/ui';
import SignalRow, { sourceSite } from './SignalRow';

// One layer of the Signal Board (published, drafts or archived) as a Mac table
// (Native, 2026-12-06). Lens chips, a High-significance toggle and search
// filter server-side through getSignalsFeedAction (which recomputes admin and
// forces guests to published-only, so the UI is never the gate); the server
// hands page 1 as `initial`. Selecting a row opens the inspector with the
// signal's summary and the claims it touches; arrows move the selection,
// Return opens the signal, Space previews it, Esc closes the preview.
export default function SignalFeed({
  initial, status, admin, reloadToken, redirectTo,
}: {
  initial: SignalsPageResult;
  status: 'published' | 'unpublished' | 'archived';
  admin: boolean;
  // Bump from a parent to force a re-fetch of the current page (e.g. after a
  // draft merge or discard elsewhere on the page changed the underlying set).
  reloadToken?: number;
  // Where admin row actions (publish/archive) return after acting.
  redirectTo?: string;
}) {
  const router = useRouter();
  const [lenses, setLenses] = useState<SignalLens[]>([]);
  const [highOnly, setHighOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<SignalsPageResult>(initial);
  const [pending, setPending] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const firstRender = useRef(true);
  const tableRef = useRef<HTMLTableElement>(null);

  // Debounce the search box; committing a new term resets to page 1.
  useEffect(() => {
    const id = setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(id);
  }, [search]);

  // Re-fetch when a committed filter or the page changes. Skip the first
  // render: the server already handed us page 1. Stale responses are dropped.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    let cancelled = false;
    setPending(true);
    (async () => {
      try {
        const r = await getSignalsFeedAction({
          status,
          lenses: lenses.length ? lenses : undefined,
          significance: highOnly ? ['high'] : undefined,
          search: debounced || undefined,
          page,
        });
        if (!cancelled) setResult(r);
      } finally {
        if (!cancelled) setPending(false);
      }
    })();
    return () => { cancelled = true; };
  }, [lenses, highOnly, debounced, page, status, reloadToken]);

  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const anyFilter = lenses.length > 0 || highOnly || !!search;
  const noun = status === 'archived' ? 'archived draft' : status === 'unpublished' ? 'draft' : 'signal';
  const selected: Signal | null = result.rows.find((r) => r.id === selectedId) ?? null;
  const inspectorOpen = previewOpen && selected !== null;

  function toggleLens(l: SignalLens) {
    setLenses((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]));
    setPage(1);
  }
  function clearAll() { setLenses([]); setHighOnly(false); setSearch(''); setDebounced(''); setPage(1); }

  function select(id: string, preview: boolean) {
    setSelectedId(id);
    if (preview) setPreviewOpen(true);
  }
  function onRowKey(e: React.KeyboardEvent<HTMLTableRowElement>, s: Signal, i: number) {
    if ((e.target as HTMLElement) !== e.currentTarget) return; // keys inside a link or button act there
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = result.rows[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (!next) return;
      setSelectedId(next.id);
      (tableRef.current?.querySelector(`tr[data-signal="${next.id}"]`) as HTMLElement | null)?.focus();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      router.push(`/signals/${s.id}`);
    } else if (e.key === ' ') {
      e.preventDefault();
      if (selectedId === s.id && previewOpen) setPreviewOpen(false); else select(s.id, true);
    } else if (e.key === 'Escape' && previewOpen) {
      setPreviewOpen(false);
    }
  }

  return (
    <div className="sb">
      <div className="sb-filters">
        <div className="sb-chips" role="group" aria-label="Filter by lens">
          {SIGNAL_LENS_SLUGS.map((l) => (
            <button key={l} type="button" className="chip" aria-pressed={lenses.includes(l)} onClick={() => toggleLens(l)}>
              <i className="key" style={{ background: signalLensColor(l) }} aria-hidden="true" />
              {SIGNAL_LENS_LABEL[l]}
            </button>
          ))}
          <button type="button" className="chip" aria-pressed={highOnly} onClick={() => { setHighOnly((v) => !v); setPage(1); }}>
            High Significance
          </button>
          {anyFilter && <button type="button" className="btn btn--plain btn--sm" onClick={clearAll}>Clear</button>}
        </div>
        <label className="search sb-search">
          <Icon name="search" />
          <input
            type="search"
            className="field__input"
            aria-label="Search titles and summaries"
            placeholder="Search titles and summaries"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <p className="sb-count" aria-live="polite">
        <span className="num">{result.total.toLocaleString('en-US')}</span> {noun}{result.total === 1 ? '' : 's'}
        {anyFilter ? ' match' : ''}
        {pending && <Spinner label="Loading" />}
      </p>

      {result.rows.length === 0 ? (
        <Empty icon="signal" title={anyFilter ? `No ${noun}s match these filters` : `No ${noun}s yet`}>
          {anyFilter ? 'Try fewer lenses, or clear the search.' : status === 'published' ? 'Published signals appear here as the pipeline and the desk add them.' : null}
        </Empty>
      ) : (
        <div className="sb-scroll" style={{ opacity: pending ? 0.55 : 1 }}>
          <table className="sb-table" ref={tableRef} aria-label={`${noun[0].toUpperCase()}${noun.slice(1)}s`}>
            <thead>
              <tr>
                <th scope="col" className="sb-date">Date</th>
                <th scope="col">Signal</th>
                <th scope="col" className="sb-source">Source</th>
                <th scope="col" className="sb-lenses">Lenses</th>
                <th scope="col" className="sb-sig">Significance</th>
                <th scope="col" className="sb-touches">Claims</th>
                {admin && <th scope="col" className="sb-actions"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((s, i) => (
                <SignalRow
                  key={s.id}
                  signal={s}
                  admin={admin}
                  redirectTo={redirectTo}
                  selected={s.id === selectedId}
                  onSelect={() => select(s.id, true)}
                  onKey={(e) => onRowKey(e, s, i)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.total > result.pageSize && (
        <nav className="sb-pager" aria-label="Pages">
          <button type="button" className="btn btn--sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            <Icon name="chevLeft" size={14} />Previous
          </button>
          <span className="c-3 num">Page {page} of {totalPages.toLocaleString('en-US')}</span>
          <button type="button" className="btn btn--sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
            Next<Icon name="chevRight" size={14} />
          </button>
        </nav>
      )}

      <Inspector
        open={inspectorOpen}
        onClose={() => setPreviewOpen(false)}
        kind="Signal"
        icon="signal"
        code={selected ? dateLabel(selected.published_at) : undefined}
        actions={selected ? (
          <>
            <ButtonLink href={`/signals/${selected.id}`} variant="primary" size="sm">Open Signal</ButtonLink>
            {selected.source_url && <ButtonLink href={selected.source_url} variant="plain" size="sm" iconEnd="open" target="_blank" rel="noopener noreferrer">Read Source</ButtonLink>}
          </>
        ) : null}
      >
        {selected && (
          <>
            <p className="insp-title">{selected.title}</p>
            <div className="insp-meta">
              <span style={{ color: significanceTextColor(selected.significance), fontWeight: 600 }}>{SIGNIFICANCE_LABEL[selected.significance]} significance</span>
              {sourceSite(selected.source_url) && <span>{sourceSite(selected.source_url)}</span>}
            </div>
            {selected.lenses.length > 0 && (
              <div className="sb-lenses sb-lenses--wrap">
                {selected.lenses.map((l) => (
                  <span key={l} className="sb-lens"><i className="key" style={{ background: signalLensColor(l) }} aria-hidden="true" />{SIGNAL_LENS_LABEL[l]}</span>
                ))}
              </div>
            )}
            {selected.summary && (
              <section className="insp-section">
                <h3>Summary</h3>
                <p className="insp-text">{selected.summary}</p>
              </section>
            )}
            <section className="insp-section">
              <h3>Claims it touches</h3>
              {selected.claim_touches.length === 0 ? (
                <p className="insp-text">Not yet linked to a claim or bridge.</p>
              ) : (
                <div className="sb-touches sb-touches--wrap">
                  {selected.claim_touches.map((code) => <Link key={code} href={touchHref(code)} className="sb-code">{code}</Link>)}
                </div>
              )}
            </section>
          </>
        )}
      </Inspector>
    </div>
  );
}
