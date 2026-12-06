import type { SignalBrief, SignalCounterpoint } from '@/lib/types';

// Presentational. The cached AI analysis a signal carries: the briefing and the
// counterpoint, each a titled section with labelled parts in a quiet well
// (Native, 2026-12-06; styles in signal-board.css `.sig-brief`). Each block
// renders only when its artifact exists.

function Para({ label, children }: { label: string; children: React.ReactNode }) {
  if (!children) return null;
  return (
    <div className="sig-brief__part">
      <h3 className="sig-brief__label">{label}</h3>
      <p>{children}</p>
    </div>
  );
}

function Bullets({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="sig-brief__part">
      <h3 className="sig-brief__label">{label}</h3>
      <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  );
}

export function SignalBriefSection({ brief }: { brief: SignalBrief }) {
  return (
    <section className="document__section">
      <h2 className="t-17">The briefing</h2>
      <div className="sig-brief">
        <Para label="What happened">{brief.what_happened}</Para>
        <Para label="Why it matters">{brief.why_it_matters}</Para>
        <Para label="What is contested">{brief.whats_contested}</Para>
        <Bullets label="What to watch next" items={brief.what_to_watch} />
      </div>
    </section>
  );
}

export function SignalCounterpointSection({ counterpoint }: { counterpoint: SignalCounterpoint }) {
  return (
    <section className="document__section">
      <h2 className="t-17">The other read</h2>
      <div className="sig-brief">
        <Para label="The contrary interpretation">{counterpoint.the_other_read}</Para>
        <Bullets label="What would deflate this signal" items={counterpoint.what_would_deflate} />
      </div>
    </section>
  );
}
