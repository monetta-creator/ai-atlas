import { routedStructured } from '../model-route';
import { cleanCompare, COMPARE_SYSTEM, percentsIn, type Compare, type RawCompare } from './compare-core';

// The pair of numbers each item compares, or null. One small call for a whole
// issue, and none at all when no item holds two percentages. Never throws: an
// issue without bars is still an issue.
export async function findCompares(texts: string[], opts: { model: string; feature: string; metadata?: Record<string, unknown> }): Promise<(Compare | null)[]> {
  const out: (Compare | null)[] = texts.map(() => null);
  const worth = texts.map((t, i) => ({ t, i })).filter(({ t }) => new Set(percentsIn(t)).size >= 2);
  if (!worth.length) return out;
  try {
    const r = await routedStructured<{ pairs?: RawCompare[] }>({
      model: opts.model, system: COMPARE_SYSTEM,
      user: worth.map(({ t, i }) => `[${i}] ${t}`).join('\n'),
      toolName: 'submit_pairs', toolDescription: 'Return the pairs of percentages.',
      schema: {
        type: 'object', additionalProperties: false, required: ['pairs'],
        properties: {
          pairs: {
            type: 'array',
            items: {
              type: 'object', additionalProperties: false, required: ['i', 'a_label', 'a_value', 'b_label', 'b_value'],
              properties: { i: { type: 'integer' }, a_label: { type: 'string' }, a_value: { type: 'number' }, b_label: { type: 'string' }, b_value: { type: 'number' } },
            },
          },
        },
      },
      maxTokens: 900, timeoutMs: 45_000, feature: opts.feature, metadata: { step: 'compare', ...opts.metadata },
    });
    for (const p of Array.isArray(r.pairs) ? r.pairs : []) {
      const i = p.i ?? -1;
      if (texts[i] !== undefined && !out[i]) out[i] = cleanCompare(p, texts[i]);
    }
  } catch (e) {
    console.error(`[newsletters] no comparisons: ${e instanceof Error ? e.message : 'model error'}`);
  }
  return out;
}
