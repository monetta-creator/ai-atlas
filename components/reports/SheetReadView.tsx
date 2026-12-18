import Link from 'next/link';
import type { ReactNode } from 'react';
import type { RoundupPack, SavedSheet } from '@/lib/types';
import { gateSheetNarrative } from '@/lib/tearsheet/generate';
import { gateRoundupNarrative } from '@/lib/research/roundup';
import ToolingReadView from './ToolingReadView';
import { Dir, Icon } from '@/components/ui';
import { SIGNIFICANCE_LABEL, SHEET_KIND_LABEL, SHEET_SECTION_TITLES } from '@/lib/format';

// The public read view of a generated report (Native, 2026-12-06: a Mac
// document): header, coverage note, the subject card, the gated narrative
// (re-gated here at the render boundary, belt and braces), the bottom line,
// then the signal record. The PDF carries the full evidence ledger; this
// view links into the Atlas instead. The weekly roundup (kind 'roundup') is
// a distinct pack shape (no node/evidence/signals) and renders through its
// own RoundupReadView below; the four tooling kinds are likewise a distinct
// shape and render through ToolingReadView, which additionally needs to know
// whether the current viewer may see a build-vs-buy brief's internal-context
// block.

// The document header shared by the three read views.
export function SheetHead({ kind, draft, title, meta, pdfHref }: { kind: string; draft: boolean; title: string; meta: ReactNode; pdfHref: string }) {
  return (
    <header className="rp-doc-head">
      <p className="rp-doc-kind"><Icon name="doc" size={14} />{kind}{draft && <span className="badge badge--warning">Draft</span>}</p>
      <h1 className="rp-doc-title">{title}</h1>
      <p className="rp-doc-meta">{meta}</p>
      <a href={pdfHref} className="btn btn--primary btn--sm"><Icon name="download" size={14} />Download PDF</a>
    </header>
  );
}

// A gated narrative section.
export function ProseSection({ id, title, html }: { id?: string; title: string; html: string | null }) {
  if (!html) return null;
  return (
    <section id={id} className="rp-doc-section">
      <h2>{title}</h2>
      <div className="report-prose" dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  );
}

export function BottomLine({ html }: { html: string | null }) {
  if (!html) return null;
  return (
    <div id="bottomLine" className="rp-bottomline">
      <p className="rp-bottomline-label"><Icon name="flag" size={14} />The bottom line</p>
      <div className="report-prose" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

export default function SheetReadView({
  saved, viewer,
}: {
  saved: SavedSheet;
  viewer: { admin: boolean; portal: boolean };
}) {
  const pack = saved.pack;
  if (pack.kind === 'roundup') return <RoundupReadView saved={saved} pack={pack} />;
  if (
    pack.kind === 'tooling_landscape' || pack.kind === 'tooling_brief' ||
    pack.kind === 'tooling_entrants' || pack.kind === 'tooling_features'
  ) {
    return <ToolingReadView saved={saved} pack={pack} viewer={viewer} />;
  }
  const titles = SHEET_SECTION_TITLES[pack.kind];
  const n = gateSheetNarrative(saved.narrative, pack);
  const scope = saved.scope_from || saved.scope_to
    ? `Scope: ${saved.scope_from ?? 'the start'} to ${saved.scope_to ?? 'now'}`
    : 'Scope: the full corpus';

  return (
    <article className="rp-doc">
      <SheetHead
        kind={SHEET_KIND_LABEL[pack.kind]}
        draft={!saved.is_published}
        title={saved.title}
        meta={`${scope}. Generated ${saved.generated_at.slice(0, 10)}.`}
        pdfHref={`/reports/sheet/${saved.id}/pdf`}
      />

      <p className="rp-doc-note">{pack.stats.corpusNote}</p>

      {(pack.kind === 'claim' || pack.kind === 'bridge') && (
        <div className="rp-subject-card">
          <p className="rp-subject-label">{pack.kind === 'bridge' ? `Bridge-claim ${pack.node.code}` : `Claim ${pack.node.code}`}</p>
          <p className="rp-subject-statement"><Link href={pack.node.href}>{pack.node.statement}</Link></p>
          {pack.node.test && (
            <>
              <p className="rp-subject-label">Would falsify it</p>
              <p className="rp-subject-test">{pack.node.test}</p>
            </>
          )}
        </div>
      )}

      <ProseSection id="reading" title={titles.reading} html={n.reading} />
      <ProseSection id="connections" title={titles.connections} html={n.connections} />
      <ProseSection id="watch" title={titles.watch} html={n.watch} />
      <BottomLine html={n.bottomLine} />

      {pack.signals.length > 0 && (
        <section className="rp-doc-section">
          <h2>Signal record <small>{pack.signals.length} signals</small></h2>
          <ul className="rp-rows">
            {pack.signals.map((sig) => (
              <li key={sig.id} className="rp-row">
                <span className="rp-row-date">{sig.published_at ?? 'Undated'}</span>
                <span className="rp-row-main">
                  <Link href={`/signals/${sig.id}`} className="rp-row-title"><span className="rp-tag">{sig.tag}</span>{sig.title}</Link>
                </span>
                <span className="rp-row-end">
                  <span>{SIGNIFICANCE_LABEL[sig.significance]}</span>
                  {sig.direction && <Dir direction={sig.direction} />}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="rp-doc-foot">
        The data half of this report is computed from the Halftone database; the narrative half is
        model-drafted over that frozen pack and passed through a citation gate, so every link
        resolves to a tracked record. The PDF carries the full evidence ledger.
      </p>
    </article>
  );
}

// The weekly research roundup's read view: same header/narrative/citation-gate
// discipline as the tear sheets above, but its own body (papers reviewed this
// week, thread updates, rising rejects) since a roundup pack carries none of
// the claim/lens/atlas shape's node/evidence/signal fields.
function RoundupReadView({ saved, pack }: { saved: SavedSheet; pack: RoundupPack }) {
  const titles = SHEET_SECTION_TITLES.roundup;
  const n = gateRoundupNarrative(saved.narrative, pack);
  const st = pack.stats;

  return (
    <article className="rp-doc">
      <SheetHead
        kind={SHEET_KIND_LABEL.roundup}
        draft={!saved.is_published}
        title={saved.title}
        meta={`Week of ${pack.scopeFrom} to ${pack.scopeTo}. Generated ${saved.generated_at.slice(0, 10)}.`}
        pdfHref={`/reports/sheet/${saved.id}/pdf`}
      />

      <p className="rp-doc-note">
        {st.papersTracked} tracked and {st.papersNoted} noted this week ({st.findings} with an
        extracted finding), {st.threadsUpdated} thread{st.threadsUpdated === 1 ? '' : 's'} refreshed,
        {' '}{st.risingRejects} rising reject{st.risingRejects === 1 ? '' : 's'} on watch.
      </p>

      <ProseSection id="reading" title={titles.reading} html={n.reading} />
      <ProseSection id="connections" title={titles.connections} html={n.connections} />
      <ProseSection id="watch" title={titles.watch} html={n.watch} />
      <BottomLine html={n.bottomLine} />

      {pack.papers.length > 0 && (
        <section className="rp-doc-section">
          <h2>Papers this week <small>{pack.papers.length} papers</small></h2>
          <ul className="rp-rows">
            {pack.papers.map((p) => (
              <li key={p.id} className="rp-row">
                <span className="rp-row-date">{p.published_on ?? 'Undated'}</span>
                <span className="rp-row-main">
                  <Link href={`/research/${p.id}`} className="rp-row-title">{p.title}</Link>
                  {p.headline_claim && <span className="rp-row-sub">{p.headline_claim}</span>}
                </span>
                <span className="rp-row-end"><span className="badge">{p.review_status}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pack.threads.length > 0 && (
        <section className="rp-doc-section">
          <h2>Threads updated <small>{pack.threads.length} threads</small></h2>
          <ul className="rp-rows">
            {pack.threads.map((t) => (
              <li key={t.slug} className="rp-row" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
                <span className="rp-row-main">
                  <Link href={`/research/threads/${t.slug}`} className="rp-row-title">{t.title}</Link>
                  {t.synthesis_excerpt && <span className="rp-row-sub">{t.synthesis_excerpt}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pack.risingRejects.length > 0 && (
        <section className="rp-doc-section">
          <h2>Rising rejects <small>{pack.risingRejects.length} papers</small></h2>
          <ul className="rp-rows">
            {pack.risingRejects.map((r) => (
              <li key={r.id} className="rp-row" style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                <span className="rp-row-main"><span className="rp-row-title">{r.title}</span></span>
                <span className="rp-row-end">
                  <span>{r.citation_count} citations</span>
                  <span className="badge">{r.review_status}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="rp-doc-foot">
        The data half of this roundup is computed from the Halftone database; the narrative half is
        model-drafted over that frozen weekly pack and passed through a citation gate, so every link
        resolves to a tracked record. The roundup publishes automatically on generation.
      </p>
    </article>
  );
}
