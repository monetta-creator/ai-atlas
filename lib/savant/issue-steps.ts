// The Friday issue's legs as run-panel steps (2026-09-27; Savant 2 legs 2026-12-06): shared by the
// desk's run button (client) and the job wrapper around runSavantIssue
// (server). Zero imports. Features name the ai_cost_log slugs each leg
// spends; `feature:leg` entries use the per-leg medians (lib/data/jobs.ts
// getFeatureStats), since the lead's many short research rounds and its one
// long final write would otherwise average into a misleading number.

import type { StepSpec } from '../jobs/core';

export const SAVANT_ISSUE_STEPS: StepSpec[] = [
  { key: 'pack', label: 'The week', running: 'Reading the week: the plan, the notebook, what moved, regulation, research, tools…' },
  { key: 'research', label: 'Research', running: 'Investigating: searching the Atlas and the web, reading primary documents, grading the evidence…', features: ['savant_research', 'savant_research', 'savant_research', 'savant_research', 'savant_research', 'savant_research'] },
  { key: 'write', label: 'Analysis and story', running: 'Weighing the explanations, stating the judgments, writing the story and choosing its exhibits…', features: ['savant_write'] },
  { key: 'editor', label: 'Standards editor', running: 'The standards editor is checking every source, number and judgment…', features: ['savant_editor'] },
  { key: 'revise', label: 'Revision', running: 'Revising what the editor ordered…', features: ['savant_revise'] },
  { key: 'briefs', label: 'Also this week', running: 'Writing the short briefs…', features: ['savant_briefs'] },
  { key: 'readings', label: 'Hypothesis ledger', running: 'Reading the open hypotheses against the week…', features: ['savant_readings'] },
  { key: 'save', label: 'Published', running: 'Gating every link, saving and publishing the issue…' },
];

const ORDER = SAVANT_ISSUE_STEPS.map((s) => s.key);

export function nextSavantStep(key: string): string | null {
  const i = ORDER.indexOf(key);
  return i >= 0 && i < ORDER.length - 1 ? ORDER[i + 1] : null;
}
