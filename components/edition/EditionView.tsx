import { EditionBanner } from '@/components/newsletters/Pictures';
import { CompareBars } from '@/components/newsletters/CompareBars';
import { pictureCaption } from '@/lib/edition/email-core';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { SavedEdition, EditionThing } from '@/lib/edition/types';
import { allowlistForEdition } from '@/lib/edition/pure';
import { groupByDesk, cleanBlindSpots } from '@/lib/edition/desks';
import { groupReadsByTag } from '@/lib/edition/builders-core';
import { fmtChange } from '@/lib/edition/markets';
import { enforceCitations } from '@/lib/citations';
import { dateLabel } from '@/lib/format';
import { Icon, Spark, Stat } from '@/components/ui';

// The daily edition's read view (Native, 2026-12-06): a calm reader, not a
// broadsheet. The day's numbers as stats, the market strip as a panel of
// sparklines, Top stories beside the column, then The industry, Things
// happen by desk, Research, What builders are reading, Sources, Tools and
// Blind spots, each a plain section of cards on the sunken ground. Renders
// one SavedEdition; used by /blotter (latest) and /blotter/[day] (archive).
// Guest-safe by construction: every field it reads comes off the pack or the
// gated narrative, never an admin column. The `admin` prop only toggles the
// model-name line in the footer.
//
// The column is the one piece of free-form model prose here, so it is
// re-gated at render, belt and braces, exactly like SheetReadView: the same
// allowlistForEdition the pack builder gates against at generation time,
// run again through enforceCitations (which sanitizes AND strips any link
// outside that allowlist), rendering only the gated result.

function isInternal(href: string): boolean {
  return href.startsWith('/') && !href.startsWith('//');
}

// Links either into the app (next/link) or out to a source (new tab), by shape.
function GoTo({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  if (isInternal(href)) return <Link href={href} className={className}>{children}</Link>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

// Source tier, T1 best to T4: a small badge, its meaning in the title.
const TIER_TITLE: Record<number, string> = {
  1: 'Tier 1 source', 2: 'Tier 2 source', 3: 'Tier 3 source', 4: 'Tier 4 source',
};
function TierBadge({ tier }: { tier: number | null }) {
  if (tier == null) return null;
  return <span className="ed-tier" data-tier={tier} title={TIER_TITLE[tier] ?? `Tier ${tier} source`}>{`T${tier}`}</span>;
}

// The pack's research kicker arrives as upper-case parts ("TRACKED",
// "BEARS ON 2"); the page sets each as a sentence-case badge.
function sentence(part: string): string {
  const s = part.trim().toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function SectionHead({ id, title, note }: { id: string; title: ReactNode; note?: ReactNode }) {
  return (
    <header className="ed-head">
      <h2 id={id} className="ed-h">{title}</h2>
      {note && <p className="ed-note">{note}</p>}
    </header>
  );
}

// Shared brief markup for The industry and Things happen by desk.
function Brief({ t }: { t: EditionThing }) {
  const inAtlas = t.href?.startsWith('/');
  return (
    <li className="ed-brief">
      <GoTo href={t.href ?? t.url} className="ed-brief-hed">{t.headline}</GoTo>
      <span className="ed-brief-meta">
        <span className="ed-brief-domain">{t.domain}</span>
        <TierBadge tier={t.tier} />
        {inAtlas && <span className="ed-inatlas">In Halftone</span>}
      </span>
    </li>
  );
}

export default function EditionView({ edition, admin }: { edition: SavedEdition; admin: boolean }) {
  const { pack, narrative } = edition;
  const allow = allowlistForEdition(pack);
  const { html: columnHtml } = enforceCitations(narrative.column.html, allow);

  const numberItems: { n: number; l: string }[] = [
    { n: pack.numbers.itemsRead, l: 'Items read' },
    { n: pack.numbers.outlets, l: 'Outlets' },
    { n: pack.numbers.signalsPublished, l: 'Signals published' },
    { n: pack.numbers.papersKept, l: 'Papers analyzed' },
    ...(pack.numbers.newTools > 0 ? [{ n: pack.numbers.newTools, l: 'New tools' }] : []),
    { n: pack.numbers.clusters, l: 'AI stories' },
  ];
  const asOf = pack.markets ? new Date(pack.markets.asOf).toISOString().slice(11, 16) : null;
  const blindSpots = cleanBlindSpots(pack.blindSpots.map((b) => ({ headline: b.headline, url: b.url, covered: false })));

  return (
    <div className="ed">
      <EditionBanner
        rows={pack.markets?.rows ?? []} stories={pack.numbers.itemsRead} front={narrative.front.length}
        caption={pictureCaption(pack.numbers.itemsRead, pack.markets?.rows ?? [])}
      />
      <div className="ed-stats" aria-label="The day in numbers">
        {numberItems.map((it) => <Stat key={it.l} figure={it.n} label={it.l} />)}
      </div>

      {pack.markets && pack.markets.rows.length > 0 && (
        <section className="ed-markets" aria-labelledby="ed-markets-h">
          <header className="ed-markets-head">
            <h2 id="ed-markets-h" className="ed-markets-title">Markets</h2>
            {asOf && <span className="ed-note">Daily closes, as of {asOf} UTC</span>}
          </header>
          <ul className="ed-market-list">
            {pack.markets.rows.map((m) => {
              const dir = m.changePct > 0 ? 'up' : m.changePct < 0 ? 'down' : 'flat';
              return (
                <li key={m.symbol} className="ed-market" data-dir={dir}>
                  <span className="ed-market-label">{m.label}</span>
                  <Spark values={m.spark} label={`${m.label}, last ${m.spark.length} closes`} width={64} height={18} />
                  <span className="ed-market-price">{m.price.toFixed(m.price >= 100 ? 0 : 2)}</span>
                  <span className="ed-market-chg">
                    <span aria-hidden="true">{dir === 'up' ? '▲' : dir === 'down' ? '▼' : '–'}</span>
                    {fmtChange(m.changePct)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="ed-lead">
        <section className="ed-front" aria-labelledby="ed-front-h">
          <SectionHead id="ed-front-h" title="Top stories" note={`${narrative.front.length} stories`} />
          <ol className="ed-stories">
            {narrative.front.map((item, i) => (
              <li key={item.clusterId} id={`front-${i}`} className="ed-story">
                <span className="ed-story-n" aria-hidden="true">{i + 1}</span>
                <div className="ed-story-body">
                  <h3 className="ed-story-hed">{item.headline}</h3>
                  <p className="ed-story-why">{item.why}</p>
                  {item.numbers && <p className="ed-story-numbers"><Icon name="chart" size={14} />{item.numbers}</p>}
                  <CompareBars compare={item.compare} />
                  {/* Editions stored before 2026-09-26 carry the literal '1 outlet'; a lone plain outlet says nothing. */}
                  {item.coverage && item.coverage !== '1 outlet' && <p className="ed-story-coverage">{item.coverage}</p>}
                  <GoTo href={item.goDeeperHref} className="ed-story-go">
                    {item.goDeeperLabel}
                    <Icon name={isInternal(item.goDeeperHref) ? 'arrowR' : 'open'} size={14} />
                  </GoTo>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <aside id="column" className="ed-column" aria-labelledby="ed-column-h">
          <p className="ed-column-label"><Icon name="quill" size={14} />The column</p>
          <h2 id="ed-column-h" className="ed-column-title">{narrative.column.title}</h2>
          {columnHtml && <div className="ed-column-prose" dangerouslySetInnerHTML={{ __html: columnHtml }} />}
        </aside>
      </div>

      {pack.industry && pack.industry.length > 0 && (
        <section className="ed-section" aria-labelledby="ed-industry-h">
          <SectionHead id="ed-industry-h" title="The industry" note="Financial services stories with no AI angle" />
          <ul className="ed-panel ed-briefgrid">
            {pack.industry.map((t) => <Brief key={t.url} t={t} />)}
          </ul>
        </section>
      )}

      {pack.thingsHappen.length > 0 && (
        <section className="ed-section" aria-labelledby="ed-desks-h">
          <SectionHead id="ed-desks-h" title="Things happen" note={`${pack.thingsHappen.length} briefs, grouped by desk`} />
          <div className="ed-masonry">
            {groupByDesk(pack.thingsHappen).map((g) => (
              <div key={g.desk} className="ed-card">
                <p className="ed-card-head"><span>{g.label}</span><span className="ed-count">{g.items.length}</span></p>
                <ul className="ed-brieflist">{g.items.map((t) => <Brief key={t.url} t={t} />)}</ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {pack.papers.length > 0 && (
        <section className="ed-section" aria-labelledby="ed-research-h">
          <SectionHead
            id="ed-research-h"
            title="Research"
            note={`${pack.numbers.papersKept} analyzed${pack.numbers.papersKept > pack.papers.length ? `, the top ${pack.papers.length} here` : ''}`}
          />
          <div className="ed-cards ed-cards--two">
            {pack.papers.map((p) => (
              <article key={p.id} className="ed-card ed-paper">
                <Link href={p.href} className="ed-paper-title">{p.title}</Link>
                {(p.finding ?? p.whoCares) && <p className="ed-paper-cares">{p.finding ?? p.whoCares}</p>}
                {p.weight && (
                  <div className="ed-paper-foot">
                    <span className="ed-weight" aria-label={`Weight ${p.weight.marks} of 3`} title={`Weight ${p.weight.marks} of 3`}>
                      {[0, 1, 2].map((i) => <i key={i} className={i < p.weight!.marks ? 'on' : undefined} />)}
                    </span>
                    {p.weight.kicker && p.weight.kicker.split(' · ').map((part) => (
                      <span key={part} className={part === 'CONTRADICTS' ? 'badge badge--contradicts' : 'badge'}>{sentence(part)}</span>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {pack.builders ? (
        <section className="ed-section" aria-labelledby="ed-builders-h">
          <SectionHead
            id="ed-builders-h"
            title="What builders are reading"
            note={`${pack.builders.reads.length} reads${pack.builders.releases.length > 0 ? `, ${pack.builders.releases.length} vendor releases` : ''}${!pack.builders.judged ? '. Unjudged today: the top stories by points.' : ''}`}
          />
          <div className="ed-masonry">
            {groupReadsByTag(pack.builders.reads).map((g) => (
              <div key={g.tag} className="ed-card">
                <p className="ed-card-head"><span>{g.label}</span><span className="ed-count">{g.items.length}</span></p>
                <ul className="ed-brieflist">
                  {g.items.map((r) => (
                    <li key={r.hnUrl} className="ed-brief">
                      <GoTo href={r.url ?? r.hnUrl} className="ed-brief-hed">{r.title}</GoTo>
                      {r.line && <p className="ed-brief-line">{r.line}</p>}
                      <span className="ed-brief-meta">
                        <a href={r.hnUrl} target="_blank" rel="noopener noreferrer" className="ed-brief-domain">
                          {r.points} points, {r.comments} comments on Hacker News
                        </a>
                        {r.showHn && <span className="badge">Show HN</span>}
                        {r.repo && <span className="badge">Repo</span>}
                        {r.debate && <span className="badge">Debate</span>}
                        {r.catalogHref && <Link href={r.catalogHref} className="ed-inatlas">In the catalog</Link>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {pack.builders.releases.length > 0 && (
              <div className="ed-card">
                <p className="ed-card-head"><span>Vendor releases</span><span className="ed-count">{pack.builders.releases.length}</span></p>
                <ul className="ed-brieflist">
                  {pack.builders.releases.map((r) => (
                    <li key={`${r.productHref}-${r.title}`} className="ed-brief">
                      <Link href={r.productHref} className="ed-release-product">{r.productName}</Link>
                      {r.url ? <GoTo href={r.url} className="ed-brief-hed">{r.title}</GoTo> : <span className="ed-brief-hed">{r.title}</span>}
                      <span className="ed-brief-meta">
                        <span className="badge">{sentence(r.kind)}</span>
                        <span>{dateLabel(r.date)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      ) : (pack.hn?.length ?? 0) > 0 ? (
        <section className="ed-section" aria-labelledby="ed-hn-h">
          <SectionHead id="ed-hn-h" title="What builders are reading" note="The Hacker News front page" />
          <ul className="ed-panel ed-briefgrid">
            {pack.hn!.map((h) => (
              <li key={h.hnUrl} className="ed-brief">
                <GoTo href={h.url ?? h.hnUrl} className="ed-brief-hed">{h.title}</GoTo>
                <span className="ed-brief-meta">
                  <span>{h.points} points</span>
                  <a href={h.hnUrl} target="_blank" rel="noopener noreferrer" className="ed-brief-domain">{h.comments} comments</a>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {pack.sources.length > 0 && (
        <section className="ed-section" aria-labelledby="ed-sources-h">
          <SectionHead id="ed-sources-h" title="Sources" note={`${pack.numbers.outlets} outlets read today across ${pack.numbers.itemsRead} items`} />
          <ul className="ed-panel ed-sources">
            {pack.sources.map((src) => (
              <li key={src.domain} className="ed-source">
                <span className="ed-source-domain">{src.domain}</span>
                <span className="ed-source-count">{src.count}</span>
                <TierBadge tier={src.tier} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="ed-cards ed-shelf">
        {pack.tools.length > 0 && (
          <section className="ed-card" aria-labelledby="ed-tools-h">
            <h2 id="ed-tools-h" className="ed-card-head"><span>Tools</span><span className="ed-count">{pack.tools.length}</span></h2>
            <ul className="ed-brieflist">
              {pack.tools.map((t) => (
                <li key={t.slug} className="ed-brief">
                  <span><Link href={t.href} className="ed-brief-hed ed-tool-name">{t.name}</Link>{t.vendor && <span className="ed-tool-vendor"> by {t.vendor}</span>}</span>
                  {t.oneLiner && <p className="ed-brief-line">{t.oneLiner}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="ed-card" aria-labelledby="ed-blind-h">
          <h2 id="ed-blind-h" className="ed-card-head"><span>Blind spots</span>{blindSpots.length > 0 && <span className="ed-count">{blindSpots.length}</span>}</h2>
          {blindSpots.length > 0 ? (
            <ul className="ed-brieflist">
              {blindSpots.map((b, i) => (
                <li key={i} className="ed-brief">
                  {b.url ? <GoTo href={b.url} className="ed-brief-hed">{b.headline}</GoTo> : <span className="ed-brief-hed">{b.headline}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="ed-empty-line">Nothing the desk knows it missed today.</p>
          )}
        </section>
      </div>

      <p className="ed-footer">
        Generated {dateLabel(pack.generatedAt)} from {pack.numbers.itemsRead} items the engines stored. Every
        link resolves to a stored record or its source.
        {pack.markets && ` Market prices as of ${asOf} UTC, from an unofficial feed.`}
        {admin && ` Model: ${narrative.model ?? 'not recorded'}.`}
      </p>
    </div>
  );
}
