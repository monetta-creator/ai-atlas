import type { Exhibit as ExhibitT, StorySource } from '@/lib/savant/story-types';
import { CiteList } from './Cite';
import KeyNumbers from './exhibits/KeyNumbers';
import Timeline from './exhibits/Timeline';
import Ach from './exhibits/Ach';
import Bars from './exhibits/Bars';
import Series from './exhibits/Series';
import Network from './exhibits/Network';
import Quadrant from './exhibits/Quadrant';
import EvidenceBoard from './exhibits/EvidenceBoard';
import { DataTable, Excerpt, Flow } from './exhibits/Static';

// One exhibit in its frame: "Exhibit N", a headline that states the point,
// the caption (what to look at), the drawing, and the sources behind it.
// The drawing is chosen by kind from a fixed, tested kit; the writer only
// chooses which kind tells the point and supplies the (checked) values.

// Kinds that read better wider than the prose measure.
const WIDE = new Set(['timeline', 'ach', 'series', 'network', 'quadrant', 'evidence', 'table']);

function itemSources(ex: ExhibitT): string[] {
  switch (ex.kind) {
    case 'keynumbers': return ex.items.map((i) => i.source);
    case 'timeline': return ex.events.map((e) => e.source ?? '');
    case 'ach': return ex.evidence.map((e) => e.source);
    case 'bars': return ex.items.map((i) => i.source);
    case 'series': return ex.resolved?.source ? [ex.resolved.source] : [];
    case 'network': return ex.edges.map((e) => e.source ?? '');
    case 'excerpt': return [ex.source];
    case 'quadrant': return ex.points.map((p) => p.source ?? '');
    case 'table': return ex.rows.map((r) => r.source ?? '');
    case 'flow': return ex.steps.map((s) => s.source ?? '');
    default: return [];
  }
}

function Body({ ex, nums, sources }: { ex: ExhibitT; nums: Record<string, number>; sources: StorySource[] }) {
  switch (ex.kind) {
    case 'keynumbers': return <KeyNumbers items={ex.items} nums={nums} />;
    case 'timeline': return <Timeline events={ex.events} nums={nums} />;
    case 'ach': return <Ach hypotheses={ex.hypotheses} evidence={ex.evidence} cells={ex.cells} reading={ex.reading} nums={nums} />;
    case 'bars': return <Bars measure={ex.measure} unit={ex.unit} items={ex.items} nums={nums} />;
    case 'series':
      return ex.resolved && ex.resolved.series.some((s) => s.points.length)
        ? <Series resolved={ex.resolved} nums={nums} title={ex.title} />
        : <p className="sv2-ex__missing">The warehouse returned no data for this chart when the issue was built.</p>;
    case 'network': return <Network nodes={ex.nodes} edges={ex.edges} nums={nums} title={ex.title} />;
    case 'excerpt': return <Excerpt source={sources.find((s) => s.id === ex.source)} text={ex.text} highlights={ex.highlights} note={ex.note} nums={nums} />;
    case 'quadrant': return <Quadrant x={ex.x} y={ex.y} points={ex.points} nums={nums} title={ex.title} />;
    case 'table': return <DataTable columns={ex.columns} rows={ex.rows} nums={nums} />;
    case 'flow': return <Flow steps={ex.steps} nums={nums} />;
    case 'evidence': return <EvidenceBoard sources={sources} nums={nums} />;
    default: return null;
  }
}

export default function Exhibit({ ex, n, nums, sources }: { ex: ExhibitT; n: number; nums: Record<string, number>; sources: StorySource[] }) {
  const cites = ex.kind === 'evidence' ? [] : [...ex.sources, ...itemSources(ex)].filter(Boolean);
  return (
    <figure className="sv2-ex" id={`exhibit-${ex.id}`} data-kind={ex.kind} data-wide={WIDE.has(ex.kind) ? '' : undefined} aria-labelledby={`exhibit-${ex.id}-t`}>
      <figcaption className="sv2-ex__head">
        <span className="sv2-ex__n">Exhibit {n}</span>
        <h3 className="sv2-ex__title" id={`exhibit-${ex.id}-t`}>{ex.title}</h3>
        {ex.caption && <p className="sv2-ex__cap">{ex.caption}</p>}
      </figcaption>
      <div className="sv2-ex__body">
        <Body ex={ex} nums={nums} sources={sources} />
      </div>
      {cites.length > 0 && (
        <div className="sv2-ex__foot">
          <CiteList ids={cites} nums={nums} />
        </div>
      )}
    </figure>
  );
}
