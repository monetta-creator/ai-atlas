import { fmtUsd, TASKS, type SavantTask } from '@/lib/savant/control';
import type { WeekCost } from '@/lib/data/savant-control';
import { TASK_COLOR } from './task-colors';
import { dateLabel } from '@/lib/format';

// Where the money goes: one stacked bar of the projected issue by task, with
// a legend that names every task and its dollars (the colour is only a mark).
export function ProjectionBar({ parts, total }: { parts: { task: SavantTask; usd: number }[]; total: number }) {
  const shown = parts.filter((p) => p.usd > 0);
  return (
    <div className="svc-proj">
      <div className="svc-proj__bar" role="img" aria-label={`Projected cost per issue ${fmtUsd(total)}: ${shown.map((p) => `${TASKS.find((t) => t.key === p.task)?.label} ${fmtUsd(p.usd)}`).join(', ')}`}>
        {shown.map((p) => (
          <span key={p.task} style={{ width: `${total > 0 ? Math.max(1.5, (p.usd / total) * 100) : 0}%`, background: TASK_COLOR[p.task] }} title={`${TASKS.find((t) => t.key === p.task)?.label}: ${fmtUsd(p.usd)}`} />
        ))}
      </div>
      <ul className="svc-legend">
        {[...shown].sort((a, b) => b.usd - a.usd).map((p) => (
          <li key={p.task}>
            <i style={{ background: TASK_COLOR[p.task] }} aria-hidden="true" />
            <span>{TASKS.find((t) => t.key === p.task)?.label}</span>
            <b className="num">{fmtUsd(p.usd)}</b>
            <span className="svc-legend__pct num">{total > 0 ? Math.round((p.usd / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// The last issue weeks' actual cost, one stacked row per week scaled to the
// most expensive week, the total printed beside it.
export function HistoryBars({ history }: { history: WeekCost[] }) {
  if (!history.length) return <p className="svc-muted">No Savant spend recorded yet.</p>;
  const max = Math.max(...history.map((w) => w.total), 0.0001);
  const keys = [...TASKS.map((t) => t.key), 'other'] as (SavantTask | 'other')[];
  return (
    <table className="svc-history">
      <caption className="sr-only">Actual Savant cost per issue week by task</caption>
      <thead>
        <tr><th scope="col">Week ending</th><th scope="col">By task</th><th scope="col" className="num">Total</th></tr>
      </thead>
      <tbody>
        {history.map((w) => (
          <tr key={w.week}>
            <td className="svc-history__week">{dateLabel(w.week) ?? w.week}</td>
            <td>
              <div className="svc-history__bar" style={{ width: `${(w.total / max) * 100}%` }} title={keys.filter((k) => w.byTask[k] > 0).map((k) => `${k === 'other' ? 'Other (old figures leg)' : TASKS.find((t) => t.key === k)?.label}: ${fmtUsd(w.byTask[k])}`).join('\n')}>
                {keys.filter((k) => w.byTask[k] > 0).map((k) => (
                  <span key={k} style={{ width: `${(w.byTask[k] / w.total) * 100}%`, background: TASK_COLOR[k] }} />
                ))}
              </div>
            </td>
            <td className="num">{fmtUsd(w.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
