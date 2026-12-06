'use client';

// The live kit (/kit): tokens with contrast computed in the browser for the
// appearance you are looking at, and every primitive in every state, drawn by
// the real components in components/ui. Change a token or a component and
// this page shows it; nothing here is a picture of the kit.

import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  AnswerBlock, Avatar, Badge, Button, ButtonLink, Callout, Checkbox, Chip, Dir, DocSection, Empty, Field, Icon, ICON_NAMES,
  IconButton, Input, InlineTally, Inspector, Kbd, List, MenuButton, Meter, Popover, Progress, Record, Row, SearchField,
  Segmented, Select, Spark, Spinner, Stat, Switch, Tally, Textarea,
} from '@/components/ui';

const TEXT_TOKENS = ['--text-1', '--text-2', '--text-3', '--accent-text', '--supports-text', '--contradicts-text', '--neutral-text', '--positive-text', '--warning-text', '--critical-text'];
const GROUNDS = ['--bg', '--bg-elevated', '--bg-sunken'];
const SWATCHES = [
  ['Grounds', ['--bg', '--bg-elevated', '--bg-sunken', '--window', '--sidebar', '--material-fill']],
  ['Fills and lines', ['--fill-1', '--fill-2', '--fill-3', '--separator', '--separator-strong', '--border']],
  ['Accent', ['--accent', '--accent-hover', '--accent-soft', '--focus']],
  ['Evidence and status', ['--supports', '--contradicts', '--neutral', '--positive', '--warning', '--critical']],
] as const;
const TYPE = [
  ['36 Display', 't-36', 'The AI Atlas'],
  ['28 Large title', 't-28', 'Claims and theses'],
  ['22 Title', 't-22', 'Enterprises achieve measurable ROI'],
  ['17 Headline', 't-17', 'Evidence per month'],
  ['15 Reading', 't-15', 'Answers, documents and anything read at length sit at fifteen points on twenty-four.'],
  ['13 Interface', 't-13', 'Controls, lists, tables and the sidebar use the Mac default of thirteen points.'],
  ['12 Secondary', 't-12', 'Meta lines, legends and captions.'],
  ['11 Smallest', 't-11', 'The floor: nothing is set smaller.'],
] as const;
const SPACE = [4, 8, 12, 16, 20, 24, 32, 40, 56, 72];

type RGBA = { r: number; g: number; b: number; a: number };
function parse(v: string): RGBA | null {
  v = v.trim();
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return { r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16), a: 1 };
  m = /^#([0-9a-f]{3})$/i.exec(v);
  if (m) { const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16)); return { r, g, b, a: 1 }; }
  m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(v);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
}
const over = (f: RGBA, b: RGBA): RGBA => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (c: RGBA) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
const ratio = (a: RGBA, b: RGBA) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Re-read the tokens whenever the appearance changes (the Mac's setting or
// the account menu's override).
function subscribeAppearance(cb: () => void) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  mq.addEventListener('change', cb);
  return () => { obs.disconnect(); mq.removeEventListener('change', cb); };
}
function appearanceKey() {
  const forced = document.documentElement.getAttribute('data-theme');
  return forced ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}

function useTokens(names: readonly string[]) {
  const key = useSyncExternalStore(subscribeAppearance, appearanceKey, () => 'server');
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    if (key === 'server') return;
    const cs = getComputedStyle(document.documentElement);
    const next: Record<string, string> = {};
    for (const n of names) next[n] = cs.getPropertyValue(n).trim();
    // Reading the cascade is only possible after mount; the timeout keeps the
    // state update out of the effect body.
    const t = window.setTimeout(() => setValues(next), 0);
    return () => window.clearTimeout(t);
  }, [key, names]);
  return { values, appearance: key };
}

const ALL_NAMES = [...TEXT_TOKENS, ...GROUNDS, ...SWATCHES.flatMap(([, n]) => n)];

function ContrastTable() {
  const { values, appearance } = useTokens(ALL_NAMES);
  if (!Object.keys(values).length) return <p className="c-3 t-12">Measuring…</p>;
  const grounds = GROUNDS.map((g) => [g, parse(values[g] ?? '')] as const);
  return (
    <div className="table-wrap">
      <table className="table contrast">
        <caption className="sr-only">Contrast of each text token on each ground, {appearance} appearance</caption>
        <thead><tr><th scope="col"><button type="button" tabIndex={-1}>Token ({appearance})</button></th>{GROUNDS.map((g) => <th key={g} scope="col" className="num"><button type="button" tabIndex={-1}>{g}</button></th>)}</tr></thead>
        <tbody>
          {TEXT_TOKENS.map((t) => {
            const c = parse(values[t] ?? '');
            return (
              <tr key={t}>
                <td><span className="mono" style={{ color: `var(${t})` }}>{t}</span></td>
                {grounds.map(([g, gc]) => {
                  const r = c && gc ? ratio(over(c, gc), gc) : null;
                  return <td key={g} className="num">{r === null ? '–' : <span className={r >= 4.5 ? 'kit-pass' : 'kit-fail'}>{r.toFixed(2)}</span>}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="c-3 t-12 kit-note">Text needs 4.5:1. Computed from the live tokens; switch the appearance in the account menu and the numbers follow. The same check runs in CI: scripts/test-design-tokens.mjs.</p>
    </div>
  );
}

function Swatches() {
  const { values } = useTokens(ALL_NAMES);
  return (
    <>
      {SWATCHES.map(([title, names]) => (
        <div key={title} className="kit-swatch-group">
          <h3 className="t-12 c-2">{title}</h3>
          <div className="kit-swatches">
            {names.map((n) => (
              <div key={n} className="kit-swatch">
                <span className="kit-swatch__chip"><i style={{ background: `var(${n})` }} /></span>
                <span><span className="mono t-12">{n}</span><span className="mono t-11 c-3 kit-swatch__value">{values[n] ?? ''}</span></span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

function Panel({ title, wide, children }: { title: string; wide?: boolean; children: React.ReactNode }) {
  return <div className={`kit-panel${wide ? ' kit-panel--wide' : ''}`}><h3>{title}</h3>{children}</div>;
}

const MONTHS = [['Sep', 1, 0], ['Oct', 1, 1], ['Nov', 0, 1], ['Dec', 4, 0], ['Jan', 4, 6], ['Feb', 4, 1], ['Mar', 3, 2], ['Apr', 7, 5], ['May', 6, 2], ['Jun', 13, 6], ['Jul', 5, 4], ['Aug', 8, 3]] as const;
function DemoChart() {
  const max = 13, w = 32;
  return (
    <svg className="chart" viewBox={`0 0 ${MONTHS.length * w} 120`} role="img" aria-label="Supporting and contradicting evidence per month, an example">
      <line className="base" x1="0" x2={MONTHS.length * w} y1="60" y2="60" />
      {MONTHS.map(([m, s, c], i) => (
        <g key={m} className="col">
          <rect className="hit" x={i * w} y="0" width={w} height="120" />
          <rect className="bar-s" x={i * w + 8} y={60 - (s / max) * 52} width={w - 16} height={(s / max) * 52} rx="2" />
          <rect className="bar-c" x={i * w + 8} y={61} width={w - 16} height={(c / max) * 52} rx="2" />
          <text x={i * w + w / 2} y="118" textAnchor="middle">{m}</text>
        </g>
      ))}
    </svg>
  );
}

export default function KitView() {
  const [seg, setSeg] = useState<'list' | 'table' | 'chart'>('list');
  const [sw, setSw] = useState(true);
  const [chip, setChip] = useState(true);
  const [insp, setInsp] = useState(false);
  return (
    <div className="kit">
      <div className="kit__intro">
        <p className="t-15 c-2">The Atlas is built from these parts. A new screen composes them: tokens for every colour, size and duration, the kit classes for every control, and the React primitives in <span className="mono">components/ui</span> that emit them. Nothing on this page is a picture: each piece is the real component.</p>
      </div>

      <DocSection title="Colour" count="semantic tokens, light and dark">
        <Swatches />
        <h3 className="t-12 c-2 kit-sub">Text contrast</h3>
        <ContrastTable />
      </DocSection>

      <DocSection title="Type" count="the macOS text styles, system face">
        <div className="kit-type">
          {TYPE.map(([label, cls, sample]) => (
            <div key={label} className="kit-type__row"><span className="c-3 t-11 mono">{label}</span><span className={cls}>{sample}</span></div>
          ))}
          <div className="kit-type__row"><span className="c-3 t-11 mono">Mono</span><span className="mono t-13">3.3  B1  S2  $0.0068</span></div>
        </div>
      </DocSection>

      <DocSection title="Space, shape, depth, motion">
        <div className="kit-grid">
          <Panel title="Spacing (4px grid)">
            {SPACE.map((s, i) => <div key={s} className="kit-space"><span className="mono t-11 c-3">--space-{i + 1}</span><span className="t-12">{s}</span><i style={{ width: s * 2 }} /></div>)}
          </Panel>
          <Panel title="Radii">
            <div className="kit-row">{['xs', 'sm', 'md', 'lg', 'xl'].map((r) => <div key={r} className="kit-radius" style={{ borderRadius: `var(--radius-${r})` }}><span className="mono t-11 c-3">{r}</span></div>)}</div>
          </Panel>
          <Panel title="Elevation">
            <div className="kit-row">{[1, 2, 3, 4].map((n) => <div key={n} className="kit-shadow" style={{ boxShadow: `var(--shadow-${n})` }}>{n}</div>)}</div>
          </Panel>
          <Panel title="Motion">
            <p className="t-12 c-2">120, 200, 320 and 480 ms. Ease-out for most changes, a spring for panels and menus. All of it stops under Reduce Motion.</p>
          </Panel>
        </div>
      </DocSection>

      <DocSection title="Icons" count={`${ICON_NAMES.length} glyphs, one family`}>
        <div className="kit-icons">
          {ICON_NAMES.map((n) => <div key={n} className="kit-icon" title={n}><Icon name={n} /><span className="t-11 c-3">{n}</span></div>)}
        </div>
      </DocSection>

      <DocSection title="Controls">
        <div className="kit-grid">
          <Panel title="Buttons" wide>
            <div className="kit-row"><Button variant="primary">Save Changes</Button><Button>Secondary</Button><Button variant="plain">Plain</Button><Button variant="quiet">Quiet</Button><Button variant="danger" icon="trash">Delete</Button><IconButton icon="share" label="Share" /></div>
            <div className="kit-row"><Button variant="primary" size="sm">Small</Button><Button size="sm" icon="retry">Try Again</Button><Button variant="primary" size="lg">Large</Button><Button loading>Working</Button><Button disabled>Disabled</Button><ButtonLink href="/signals" variant="plain" iconEnd="chevRight">A Link</ButtonLink></div>
          </Panel>
          <Panel title="Fields">
            <Field label="Email" hint="Your work address" htmlFor="kit-email"><Input id="kit-email" placeholder="name@company.com" /></Field>
            <Field label="Question" htmlFor="kit-q" error="Write at least three words."><Textarea id="kit-q" defaultValue="AI" /></Field>
            <Field label="Lens" htmlFor="kit-lens"><Select id="kit-lens" defaultValue="market"><option value="market">Market</option><option value="labor">Labor</option></Select></Field>
            <SearchField placeholder="Search" aria-label="Search the kit" />
          </Panel>
          <Panel title="Choices">
            <Segmented label="View" value={seg} onChange={setSeg} items={[{ value: 'list', label: 'List' }, { value: 'table', label: 'Table' }, { value: 'chart', label: 'Chart' }]} />
            <div className="kit-row"><Switch label="Web search" checked={sw} onChange={setSw} /><span className="t-13">Web search</span></div>
            <Checkbox label="Include neutral evidence" defaultChecked />
            <div className="kit-row"><Chip pressed={chip} onClick={() => setChip((v) => !v)} count={11}>Market</Chip><Chip count={2}>Labor</Chip><Chip disabled>Society</Chip></div>
          </Panel>
          <Panel title="Marks">
            <div className="kit-row"><Badge>Neutral</Badge><Badge tone="accent">Accent</Badge><Badge tone="positive" icon="check">Passed</Badge><Badge tone="warning">Thin</Badge><Badge tone="critical">Failed</Badge></div>
            <div className="kit-row"><Kbd>⌘K</Kbd><Kbd>⇧⌘O</Kbd><Kbd>esc</Kbd><Avatar name="Kevin" /><Avatar /><Spinner label="Loading" /></div>
            <Progress value={62} label="Field Report progress" />
            <Progress label="Waiting for the model" />
          </Panel>
          <Panel title="Menus and popovers">
            <div className="kit-row">
              <MenuButton label="Sort" triggerClass="btn btn--secondary" trigger={<>Sort by Date <Icon name="chevDown" size={12} /></>} entries={[
                { id: 'h', header: 'Sort' }, { id: 'd', label: 'Date', checked: true }, { id: 's', label: 'Significance', checked: false }, { id: 'x', separator: true }, { id: 'c', label: 'Copy Link', icon: 'link', kbd: '⌘C' },
              ]} />
              <Popover label="About this view" trigger={<Icon name="info" />}>
                <h3>About this view</h3><p className="t-13 c-2">A popover holds a short explanation or a small form, and closes with Esc.</p>
              </Popover>
              <Button onClick={() => setInsp(true)} icon="sidebarR">Open the Inspector</Button>
            </div>
          </Panel>
          <Panel title="Disclosure">
            <details>
              <summary className="disclosure">Show every step (12)</summary>
              <p className="c-2" style={{ margin: '8px 0 0', fontSize: 13 }}>The summary carries <code>.disclosure</code>; the chevron turns when it opens.</p>
            </details>
          </Panel>
          <Panel title="Empty state">
            <Empty icon="signal" title="No signals for this lens yet" action={<Button size="sm">Clear Filters</Button>}>New signals land every weekday morning.</Empty>
          </Panel>
        </div>
      </DocSection>

      <DocSection title="Data">
        <div className="kit-grid">
          <Panel title="Stats and tally" wide>
            <div className="kit-stats"><Stat figure={219} label="Total" /><Stat figure={78} label="Supporting" keyTone="supports" /><Stat figure={36} label="Contradicting" keyTone="contradicts" /><Stat figure={105} label="Neutral" keyTone="neutral" /></div>
            <Tally supports={78} contradicts={36} neutral={105} />
            <p className="t-13">Inline after a claim citation: <span className="ask-cite" data-kind="claim">3.7</span><InlineTally supports={8} contradicts={2} /></p>
          </Panel>
          <Panel title="Direction and confidence">
            <div className="kit-row"><Dir direction="supports" /><Dir direction="contradicts" /><Dir direction="neutral" /></div>
            <div className="kit-row"><Meter label="thin" /><Meter label="contested" /><Meter label="leaning" /><Meter label="settled" /></div>
            <div className="kit-row"><Spark values={[1, 1, 0, 4, 4, 4, 3, 7, 6, 13, 5, 8]} label="Supporting evidence per month, an example" /><span className="t-12 c-2">Sparkline</span></div>
          </Panel>
          <Panel title="Rows">
            <List label="Example rows">
              <Row href="/claim/3.3" icon="claim" title="Enterprises achieve measurable ROI" meta={<><span className="mono">3.3</span><span>Economics</span></>} end={<Meter label="contested" />} />
              <Row icon="signal" title="OpenAI trails internal revenue targets" meta="wsj.com, Dec 4" end={<Badge>High</Badge>} selected />
            </List>
          </Panel>
          <Panel title="Record">
            <Record kind="Claim" icon="claim" code="3.3" title="Enterprises achieve measurable ROI and renew or expand, not just pilot.">Falsified if net revenue retention and pilot-to-production stay low across the base.</Record>
          </Panel>
        </div>
      </DocSection>

      <DocSection title="Documents and generated blocks">
        <div className="kit-grid">
          <Panel title="Callout" wide>
            <Callout label="The test">Net revenue retention and pilot-to-production stay low across the base.</Callout>
          </Panel>
          <Panel title="Answer block, chart" wide>
            <AnswerBlock kind="chart" title="Evidence per month" sub="An example drawn with the kit chart classes">
              <div className="chart__legend"><span><i className="key key--supports" />Supporting</span><span><i className="key key--contradicts" />Contradicting</span></div>
              <DemoChart />
            </AnswerBlock>
          </Panel>
        </div>
      </DocSection>

      <Inspector open={insp} onClose={() => setInsp(false)} kind="Claim" icon="claim" code="3.3" actions={<Button variant="primary" size="sm" onClick={() => setInsp(false)}>Ask About This</Button>}>
        <h2 className="insp-title">Enterprises achieve measurable ROI and renew or expand, not just pilot.</h2>
        <div className="insp-meta"><Meter label="contested" /><span>Economics</span></div>
        <section className="insp-section"><h3>Evidence</h3><Tally supports={78} contradicts={36} neutral={105} /></section>
        <section className="insp-section"><h3>The test</h3><p className="insp-text">Net revenue retention and pilot-to-production stay low across the base.</p></section>
      </Inspector>
    </div>
  );
}
