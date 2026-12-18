import { NameMark } from '@/components/newsletters/Pictures';
import type { ReactNode } from 'react';
import type { SavedSavantIssue, HypothesisReading } from '@/lib/savant/types';
import { citationOrder, GRADE_LABEL, type Block, type Exhibit as ExhibitT, type Grade, type IssueBrief } from '@/lib/savant/story-types';
import { allowlistForSavant } from '@/lib/savant/allowlist';
import { dateLabel } from '@/lib/format';
import { Icon, type IconName } from '@/components/ui';
import { Md, mdInline, type Nums, type Allow } from './md';
import SourceProvider from './SourceContext';
import Cite from './Cite';
import Hero from './Hero';
import Judgments from './Judgments';
import Rail, { type RailSection } from './Rail';
import Exhibit from './Exhibit';
import { sourceMeta } from './source-meta';

// Savant 2 on the web (2026-12-06): the investigation as a visual story.
// Bottom line up front, then the story with its exhibits placed where the
// writer put them, then the case against, what would change the view, the
// week's briefs, the hypothesis ledger, the method and the graded sources.
// Server-rendered; only the pieces that move (footnotes and the source
// panel, the rail, the interactive exhibits) are client components. Model
// text only ever becomes React text: no HTML from the model is injected.

const BRIEF_KIND: Record<IssueBrief['kind'], { label: string; icon: IconName }> = {
  map: { label: 'On the map', icon: 'map' },
  regulation: { label: 'Regulation', icon: 'shield' },
  research: { label: 'Research', icon: 'flask' },
  tools: { label: 'Tools', icon: 'wrench' },
  other: { label: 'Also', icon: 'bulb' },
};

const DIRECTION: Record<HypothesisReading['direction'], { label: string; icon: IconName }> = {
  strengthened: { label: 'Strengthened', icon: 'up' },
  weakened: { label: 'Weakened', icon: 'chevDown' },
  unchanged: { label: 'Unchanged', icon: 'equalC' },
  closed: { label: 'Closed', icon: 'checkCircle' },
  retired: { label: 'Retired', icon: 'minusC' },
};

const CALLOUT: Record<Extract<Block, { type: 'callout' }>['tone'], IconName> = {
  finding: 'bulb', counter: 'warning', method: 'flask', note: 'info',
};

const GRADES: Grade[] = ['A', 'B', 'C', 'D'];

function DirChip({ d }: { d: HypothesisReading['direction'] }) {
  const m = DIRECTION[d];
  return <span className="sv2-dir" data-dir={d}><Icon name={m.icon} size={12} />{m.label}</span>;
}

function Section({ id, title, kicker, children }: { id: string; title: string; kicker?: string; children: ReactNode }) {
  return (
    <section className="sv2-after" id={id} aria-labelledby={`${id}-h`}>
      {kicker && <p className="sv2-after__kicker">{kicker}</p>}
      <h2 className="sv2-h2" id={`${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}

export default function StoryView({ saved, admin = false }: { saved: SavedSavantIssue; admin?: boolean }) {
  const { pack, narrative } = saved;
  const story = narrative.story!;
  const order = citationOrder(story);
  const nums: Nums = Object.fromEntries(order);
  const sources = [...story.sources].sort((a, b) => (nums[a.id] ?? 999) - (nums[b.id] ?? 999));

  // Links: the story's own sources plus the pack's citation allow-list.
  const allowSet = new Set<string>(allowlistForSavant(pack).hrefs);
  for (const s of story.sources) allowSet.add(s.url);
  const allow: Allow = allowSet;

  // Exhibits in reading order: placed ones where the writer put them, the
  // rest after the story. Each is numbered once.
  const byId = new Map(story.exhibits.map((x) => [x.id, x]));
  const placed: ExhibitT[] = [];
  for (const b of story.blocks) if (b.type === 'exhibit' && byId.has(b.id) && !placed.includes(byId.get(b.id)!)) placed.push(byId.get(b.id)!);
  const trailing = story.exhibits.filter((x) => !placed.includes(x));
  const numbered = [...placed, ...trailing];
  const exNum = (x: ExhibitT) => numbered.indexOf(x) + 1;

  const readings = narrative.hypotheses.readings;
  // Retired hypotheses leave the ledger: counted, never restated (a retired
  // statement can carry framing the issue no longer uses).
  const live = readings.filter((r) => r.direction !== 'retired');
  const retired = readings.length - live.length;
  const movedReadings = live.filter((r) => r.moved || r.direction === 'closed');
  const restReadings = live.filter((r) => !movedReadings.includes(r));
  const briefs = narrative.briefs ?? [];
  const legIssues = (narrative.diagnostics ?? []).filter((d) => d.status !== 'ok');
  const editor = narrative.editor;
  const research = narrative.research;

  const sections: RailSection[] = [
    ...(story.judgments.length ? [{ id: 'bottom-line', label: 'The bottom line' }] : []),
    ...story.blocks.filter((b): b is Extract<Block, { type: 'h' }> => b.type === 'h').map((b) => ({ id: `s-${b.id}`, label: b.text })),
    ...(story.counter ? [{ id: 'case-against', label: 'The case against' }] : []),
    ...(story.changeView.length ? [{ id: 'change-view', label: 'What would change our view' }] : []),
    ...(briefs.length ? [{ id: 'briefs', label: 'Also this week' }] : []),
    ...(readings.length || narrative.hypotheses.fresh ? [{ id: 'hypotheses', label: 'Hypotheses' }] : []),
    { id: 'method', label: 'How this was done' },
    ...(sources.length ? [{ id: 'sources', label: 'Sources' }] : []),
  ];

  const ledeAt = story.blocks.findIndex((b) => b.type === 'p');
  const firstPlacement = new Map<string, number>();
  story.blocks.forEach((b, i) => { if (b.type === 'exhibit' && !firstPlacement.has(b.id)) firstPlacement.set(b.id, i); });
  const renderBlock = (b: Block, i: number): ReactNode => {
    switch (b.type) {
      case 'p':
        return <Md key={i} md={b.md} nums={nums} allow={allow} className={i === ledeAt ? 'sv2-p sv2-p--lede' : 'sv2-p'} />;
      case 'h':
        return <h2 key={i} id={`s-${b.id}`} className="sv2-h2 sv2-h2--story">{b.text}</h2>;
      case 'quote':
        return (
          <blockquote key={i} className="sv2-pull">
            <p>{b.text}</p>
          </blockquote>
        );
      case 'callout':
        return (
          <aside key={i} className="sv2-callout" data-tone={b.tone} aria-label={b.title}>
            <p className="sv2-callout__title"><Icon name={CALLOUT[b.tone]} size={14} />{b.title}</p>
            <Md md={b.md} nums={nums} allow={allow} className="sv2-callout__body" />
          </aside>
        );
      case 'exhibit': {
        const x = byId.get(b.id);
        return x && firstPlacement.get(b.id) === i ? <Exhibit key={i} ex={x} n={exNum(x)} nums={nums} sources={sources} /> : null;
      }
      default:
        return null;
    }
  };

  return (
    <SourceProvider sources={sources} nums={nums}>
      <article className="sv2" aria-label={story.title}>
        <Hero story={story} issueNumber={pack.issueNumber} weekEnd={saved.week_end} exhibitCount={numbered.length} />
        <Judgments judgments={story.judgments} nums={nums} allow={allow} />

        <div className="sv2-body sv2-bleed" id="sv2-body">
          <Rail sections={sections} bodyId="sv2-body" />
          <div className="sv2-main">
            <div className="sv2-story" id="lead">
              {story.blocks.map(renderBlock)}
              {trailing.map((x) => <Exhibit key={x.id} ex={x} n={exNum(x)} nums={nums} sources={sources} />)}
            </div>

            {story.counter && (
              <Section id="case-against" title="The case against" kicker="Red team">
                <div className="sv2-counter">
                  <Md md={story.counter} nums={nums} allow={allow} className="sv2-counter__body" />
                </div>
              </Section>
            )}

            {story.changeView.length > 0 && (
              <Section id="change-view" title="What would change our view">
                <ol className="sv2-change">
                  {story.changeView.map((c, i) => (
                    <li key={i}><span className="sv2-change__n" aria-hidden="true">{i + 1}</span><span>{mdInline(c, nums, `cv${i}`, allow)}</span></li>
                  ))}
                </ol>
              </Section>
            )}

            {briefs.length > 0 && (
              <Section id="briefs" title="Also this week">
                <div className="sv2-briefs">
                  {briefs.map((b, i) => (
                    <article key={i} className="sv2-brief" data-kind={b.kind}>
                      <p className="sv2-brief__kind"><Icon name={BRIEF_KIND[b.kind].icon} size={12} />{BRIEF_KIND[b.kind].label}</p>
                      <h3 className="sv2-brief__title">{b.title}</h3>
                      <Md md={b.md} nums={nums} allow={allow} className="sv2-brief__body" />
                    </article>
                  ))}
                </div>
              </Section>
            )}

            {(readings.length > 0 || narrative.hypotheses.fresh) && (
              <Section id="hypotheses" title="Hypotheses" kicker="The ledger">
                <p className="sv2-after__lede">Every issue poses a testable hypothesis with a horizon; later issues read the evidence against it until it is closed.</p>
                {narrative.hypotheses.fresh && (
                  <div className="sv2-fresh">
                    <p className="sv2-fresh__label"><Icon name="sparkles" size={12} />Posed this week</p>
                    <p className="sv2-fresh__text">{narrative.hypotheses.fresh.statement}</p>
                  </div>
                )}
                {movedReadings.length > 0 && (
                  <div className="sv2-moved">
                    {movedReadings.map((r) => (
                      <div key={r.id} className="sv2-hypo" data-dir={r.direction}>
                        <div className="sv2-hypo__head">
                          <DirChip d={r.direction} />
                          <span className="sv2-hypo__dates">
                            Posed {dateLabel(r.posedWeek) ?? r.posedWeek}{r.horizon ? ` · Due ${dateLabel(r.horizon) ?? r.horizon}` : ''}
                          </span>
                        </div>
                        <p className="sv2-hypo__statement">{r.statement}</p>
                        {r.note && <Md md={r.note} nums={nums} allow={allow} className="sv2-hypo__note" />}
                        {r.verdict && <p className="sv2-hypo__verdict"><Icon name="checkCircle" size={12} />Verdict: {r.verdict}</p>}
                      </div>
                    ))}
                  </div>
                )}
                {restReadings.length > 0 && (
                  <div className="sv2-ledger">
                    <p className="sv2-ledger__label">Still open, not moved this week</p>
                    <ul>
                      {restReadings.map((r) => (
                        <li key={r.id} data-dir={r.direction}>
                          <span className="sv2-ledger__statement">{r.statement}</span>
                          <DirChip d={r.direction} />
                          <span className="sv2-ledger__due">{r.horizon ? `Due ${dateLabel(r.horizon) ?? r.horizon}` : '–'}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {retired > 0 && (
                  <p className="sv2-ledger__retired"><Icon name="minusC" size={12} />{retired === 1 ? 'One hypothesis was' : `${retired} hypotheses were`} retired this week and left the ledger.</p>
                )}
              </Section>
            )}

            <Section id="method" title="How this was done">
              {story.method && <Md md={story.method} nums={nums} allow={allow} className="sv2-method" />}
              <dl className="sv2-facts">
                <div><dt>Sources</dt><dd>{sources.length}</dd></div>
                {GRADES.map((g) => {
                  const c = sources.filter((s) => s.grade === g).length;
                  return c ? <div key={g}><dt>Grade {g}</dt><dd>{c}</dd></div> : null;
                })}
                {research.webSearches > 0 && <div><dt>Web searches</dt><dd>{research.webSearches}</dd></div>}
                {research.roundsUsed > 0 && <div><dt>Research rounds</dt><dd>{research.roundsUsed}</dd></div>}
                <div><dt>Exhibits</dt><dd>{numbered.length}</dd></div>
              </dl>
              {editor?.note && (
                <figure className="sv2-editor">
                  <blockquote><p>{editor.note}</p></blockquote>
                  <figcaption>Signed, {editor.name}</figcaption>
                </figure>
              )}
            </Section>

            {sources.length > 0 && (
              <Section id="sources" title="Sources">
                <p className="sv2-after__lede">Graded by what each source is: A, a primary document or official data; B, established reporting or the company&rsquo;s own statement; C, single-source or secondhand; D, unverified.</p>
                <div className="sv2-srcs">
                  {GRADES.map((g) => {
                    const list = sources.filter((s) => s.grade === g);
                    if (!list.length) return null;
                    return (
                      <div key={g} className="sv2-srcs__group">
                        <p className="sv2-srcs__head"><span className="sv2-grade" data-grade={g} aria-hidden="true">{g}</span>{GRADE_LABEL[g]}</p>
                        <ol>
                          {list.map((s) => {
                            const ext = !s.url.startsWith('/');
                            return (
                              <li key={s.id} className="sv2-srcs__item">
                                <Cite id={s.id} n={nums[s.id]} />
                                <span className="sv2-srcs__text">
                                  <a href={s.url} className="sv2-srcs__title" {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{s.title}</a>
                                  <span className="sv2-srcs__meta">{sourceMeta(s, true)}</span>
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    );
                  })}
                </div>
              </Section>
            )}

            {admin && legIssues.length > 0 && (
              <aside className="sv2-diag" aria-label="Build diagnostics">
                <p className="sv2-diag__title"><Icon name="warning" size={14} />Build diagnostics · admin only</p>
                <ul>
                  {legIssues.map((d, i) => (
                    <li key={i} data-status={d.status}>
                      <span className="sv2-diag__leg">{d.leg}</span>
                      <span className="sv2-diag__status">{d.status}</span>
                      <span className="sv2-diag__note">{[d.note, d.model, d.ms ? `${(d.ms / 1000).toFixed(1)}s` : null].filter(Boolean).join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              </aside>
            )}

            <footer className="sv2-colophon">
              <span className="sv2-colophon__sig"><NameMark name="savant" /></span>
              <p>An autonomous research agent with an editorial point of view. Produced by Halftone.</p>
              <p className="sv2-colophon__meta">Issue No. {pack.issueNumber} · Week ending {dateLabel(saved.week_end) ?? saved.week_end}</p>
            </footer>
          </div>
        </div>
      </article>
    </SourceProvider>
  );
}
