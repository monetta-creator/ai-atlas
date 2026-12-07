import { q } from '../db';
import { METRIC_BY_CODE, METRIC_SOURCE_LABEL, metricSourceUrl } from './metric-codes';
import type { SavantStory, StorySource, Exhibit } from './story-types';

// Savant 2's line charts (2026-12-06): the writer asks for a metric and the
// companies; the server reads the numbers from the metrics warehouse, so a
// chart never carries a number the model typed. The reader organization (the
// registry's `self` tier) and anything on the desk's avoid list are never
// charted. Each charted company's public series becomes a grade-A data
// source on the story, so the chart has a source line like every exhibit.

interface CompanyRow { slug: string; name: string; cik: string | number | null; rssd_id: string | null; fdic_cert: string | null; cfpb_name: string | null; ats: { board?: string } | null }

export async function trackedForCharts(avoid: string[]): Promise<{ slug: string; name: string }[]> {
  const rows = await q<{ slug: string; name: string }>(
    `select slug, name from intel_companies where active and tier::text <> 'self' order by name`).catch(() => []);
  const bad = avoid.map((a) => a.toLowerCase()).filter(Boolean);
  return rows.filter((r) => !bad.some((b) => r.name.toLowerCase().includes(b) || r.slug.includes(b)));
}

export async function resolveSeries(story: SavantStory, avoid: string[]): Promise<{ story: SavantStory; dropped: string[] }> {
  const wanted = story.exhibits.filter((e): e is Extract<Exhibit, { kind: 'series' }> => e.kind === 'series');
  if (!wanted.length) return { story, dropped: [] };
  const dropped: string[] = [];
  const bad = avoid.map((a) => a.toLowerCase()).filter(Boolean);
  const companies = await q<CompanyRow>(
    `select slug, name, cik, rssd_id, fdic_cert, cfpb_name, ats from intel_companies where active and tier::text <> 'self'`);
  const allowed = companies.filter((c) => !bad.some((b) => c.name.toLowerCase().includes(b) || c.slug.includes(b)));
  const find = (e: string) => {
    const k = e.trim().toLowerCase();
    return allowed.find((c) => c.slug === k) ?? allowed.find((c) => c.name.toLowerCase() === k) ?? allowed.find((c) => c.name.toLowerCase().includes(k) && k.length >= 4);
  };

  const sources: StorySource[] = [...story.sources];
  let nextId = sources.reduce((m, s) => Math.max(m, Number(s.id.slice(1)) || 0), 0);
  const sourceFor = new Map<string, string>();   // company|code -> source id
  const keep = new Set<string>();
  const exhibits: Exhibit[] = [];

  for (const e of story.exhibits) {
    if (e.kind !== 'series') { exhibits.push(e); continue; }
    const def = METRIC_BY_CODE[e.query.metric];
    const ents = [...new Map(e.query.entities.map(find).filter((c): c is CompanyRow => Boolean(c)).map((c) => [c.slug, c])).values()].slice(0, 6);
    if (!def || !ents.length) { dropped.push(`exhibit ${e.id} (series) dropped: no tracked company matched ${e.query.entities.join(', ')}`); continue; }
    const rows = await q<{ company_slug: string; period: string; value: number }>(
      `select company_slug, period::text as period, value::float as value from (
         select company_slug, period, value, row_number() over (partition by company_slug order by period desc) as rn
           from intel_metrics
          where metric_code = $1 and company_slug = any($2) and value is not null
            and ($3::date is null or period >= $3::date) and ($4::date is null or period <= $4::date)
       ) x where rn <= 12 order by company_slug, period`,
      [def.code, ents.map((c) => c.slug), e.query.from || null, e.query.to || null]
    );
    const series = ents.map((c) => ({ name: c.name, points: rows.filter((r) => r.company_slug === c.slug).map((r) => ({ x: r.period.slice(0, 10), y: Number(r.value) })) }))
      .filter((s) => s.points.length >= 2);
    if (!series.length) { dropped.push(`exhibit ${e.id} (series) dropped: the warehouse has fewer than two periods of ${def.code} for those companies`); continue; }
    const ids: string[] = [];
    for (const c of ents.filter((x) => series.some((s) => s.name === x.name))) {
      const key = `${c.slug}|${def.code}`;
      let id = sourceFor.get(key);
      if (!id) {
        const url = metricSourceUrl(def.source, { cik: c.cik, fdic_cert: c.fdic_cert, rssd_id: c.rssd_id, cfpb_name: c.cfpb_name, ats_board: c.ats?.board ?? null });
        if (!url) continue;
        const existing = sources.find((s) => s.url === url);
        if (existing) id = existing.id;
        else {
          id = `d${++nextId}`;
          const last = rows.filter((r) => r.company_slug === c.slug).at(-1)?.period.slice(0, 10) ?? null;
          sources.push({ id, title: `${c.name}: ${def.label}`, publisher: METRIC_SOURCE_LABEL[def.source], url, type: 'data', grade: 'A', date: last, quote: null });
        }
        sourceFor.set(key, id);
      }
      ids.push(id);
    }
    const unit = def.unit === 'usd_thousands' ? 'USD thousands' : def.unit === 'usd' ? 'USD' : def.unit === 'percent' ? 'percent' : def.unit === 'per_share' ? 'USD per share' : def.unit;
    exhibits.push({ ...e, sources: [...new Set([...e.sources, ...ids])], resolved: { unit, source: METRIC_SOURCE_LABEL[def.source], series } });
    keep.add(e.id);
  }
  const removed = new Set(wanted.filter((w) => !keep.has(w.id)).map((w) => w.id));
  const blocks = story.blocks.filter((b) => !(b.type === 'exhibit' && removed.has(b.id)));
  return { story: { ...story, exhibits, blocks, sources }, dropped };
}
