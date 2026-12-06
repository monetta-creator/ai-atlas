import Link from 'next/link';
import type { SavedSheet, ToolingPack } from '@/lib/types';
import { gateToolingNarrative } from '@/lib/tooling/reports';
import { SHEET_KIND_LABEL, SHEET_SECTION_TITLES, TOOLING_MATURITY_LABEL, TOOLING_EVENT_LABEL } from '@/lib/format';
import { BottomLine, ProseSection, SheetHead } from './SheetReadView';

// The four tooling report kinds' read view (the RoundupReadView idiom, as a
// Native document): header, the internal-context block for a build-vs-buy
// brief (admin/portal only, even on a published brief, since publishing a
// brief still must not leak the requesting team's background to a guest),
// the gated narrative, a product list, then a per-kind extra (entrants also
// lists tracked-product moves; features also lists the feature matrix).
// Server component: the pack never reaches a client component.
export default function ToolingReadView({
  saved, pack, viewer,
}: {
  saved: SavedSheet;
  pack: ToolingPack;
  viewer: { admin: boolean; portal: boolean };
}) {
  const titles = SHEET_SECTION_TITLES[pack.kind];
  const n = gateToolingNarrative(saved.narrative, pack);
  const showInternal = viewer.admin || viewer.portal;

  const subject =
    pack.kind === 'tooling_landscape' ? pack.category_name :
    pack.kind === 'tooling_brief' ? pack.capability :
    pack.kind === 'tooling_entrants' ? `Week ending ${pack.to}` :
    `${pack.category_name}, features`;

  return (
    <article className="rp-doc">
      <SheetHead
        kind={SHEET_KIND_LABEL[pack.kind]}
        draft={!saved.is_published}
        title={saved.title}
        meta={`${subject}. Generated ${saved.generated_at.slice(0, 10)}.`}
        pdfHref={`/reports/sheet/${saved.id}/pdf`}
      />

      {pack.kind === 'tooling_brief' && showInternal && pack.internal.ourContext && (
        <div className="rp-subject-card">
          <p className="rp-subject-label">Internal context (not shown to guests)</p>
          <p className="rp-subject-test" style={{ whiteSpace: 'pre-wrap' }}>{pack.internal.ourContext}</p>
        </div>
      )}

      <ProseSection title={titles.reading} html={n.reading} />
      <ProseSection title={titles.connections} html={n.connections} />
      <ProseSection title={titles.watch} html={n.watch} />
      <BottomLine html={n.bottomLine} />

      {pack.kind === 'tooling_features' && pack.features.length > 0 && (
        <section className="rp-doc-section">
          <h2>Feature matrix <small>{pack.features.length} features</small></h2>
          <ul className="rp-rows">
            {pack.features.map((f) => (
              <li key={f.tag} className="rp-row" style={{ gridTemplateColumns: 'minmax(140px, 0.6fr) minmax(0, 1fr) auto' }}>
                <span className="rp-row-title">{f.tag}{f.novel && <span className="badge badge--accent" style={{ marginLeft: 6 }}>Novel</span>}</span>
                <span className="rp-row-sub">{f.products.join(', ')}</span>
                <span className="rp-row-end">{f.count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pack.products.length > 0 && (
        <section className="rp-doc-section">
          <h2>Products <small>{pack.products.length} products</small></h2>
          <ul className="rp-rows">
            {pack.products.map((p) => {
              const facts = [
                p.deployment.length ? p.deployment.join(', ') : null,
                p.pricing_model,
                p.features.length ? p.features.slice(0, 4).join(', ') : null,
              ].filter(Boolean) as string[];
              return (
                <li key={p.id} className="rp-row" style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                  <span className="rp-row-main">
                    <Link href={p.href} className="rp-row-title">{p.name}{p.vendor && <span className="rp-row-sub"> by {p.vendor}</span>}</Link>
                    {p.one_liner && <span className="rp-row-sub">{p.one_liner}</span>}
                    {facts.length > 0 && <span className="rp-row-sub">{facts.join('; ')}</span>}
                  </span>
                  <span className="rp-row-end"><span className="badge">{TOOLING_MATURITY_LABEL[p.maturity]}</span></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {pack.kind === 'tooling_entrants' && pack.events.length > 0 && (
        <section className="rp-doc-section">
          <h2>Moves on tracked products <small>{pack.events.length} moves</small></h2>
          <ul className="rp-rows">
            {pack.events.map((e, i) => (
              <li key={i} className="rp-row">
                <span className="rp-row-date">{e.date}</span>
                <span className="rp-row-main">
                  {e.url ? (
                    <a href={e.url} target="_blank" rel="noopener" className="rp-row-title">{e.title}</a>
                  ) : (
                    <span className="rp-row-title">{e.title}</span>
                  )}
                  <span className="rp-row-sub">{e.product_name}</span>
                </span>
                <span className="rp-row-end"><span className="badge">{TOOLING_EVENT_LABEL[e.kind]}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="rp-doc-foot">
        The data half of this report is computed from the AI Tooling Monitor catalog; the narrative
        half is model-drafted over that frozen pack and passed through a citation gate, so every link
        resolves to a tracked product or event.
      </p>
    </article>
  );
}
