import { SCAN_ENRICH_MODELS } from '@/lib/scan/models';
import type { ToolingModelStat } from '@/lib/data';

// The enrichment model A/B, grouped by enriched_by: quality proxies (average
// fit, average feature count) alongside latency from ai_cost_log. Pure
// presentation, so this stays a plain (non-client) component.
export default function ToolingModelAb({ stats }: { stats: ToolingModelStat[] }) {
  if (stats.length === 0) return null;
  const modelLabel = new Map(SCAN_ENRICH_MODELS.map((m) => [m.id, m.label]));
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="eng-table">
        <thead>
          <tr style={{ textAlign: 'left', color: 'var(--faint-ink)' }}>
            <th>Model</th>
            <th style={{ textAlign: 'right' }}>Products</th>
            <th style={{ textAlign: 'right' }}>Avg fit</th>
            <th style={{ textAlign: 'right' }}>Avg features</th>
            <th style={{ textAlign: 'right' }}>Avg ms</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((m) => (
            <tr key={m.model} style={{ color: 'var(--dim)' }}>
              <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                {modelLabel.get(m.model) ?? m.model}
              </td>
              <td style={{ textAlign: 'right' }}>{m.count}</td>
              <td style={{ textAlign: 'right' }}>{m.avgFit ?? '–'}</td>
              <td style={{ textAlign: 'right' }}>{m.avgFeatureCount ?? '–'}</td>
              <td style={{ textAlign: 'right' }}>{m.avgWallMs ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
