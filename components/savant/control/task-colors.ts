import type { SavantTask } from '@/lib/savant/control';

// The mark colour per task on the control panel's cost bars (marks only:
// every bar also carries its task's name and dollar figure as text).
export const TASK_COLOR: Record<SavantTask | 'other', string> = {
  plan: 'var(--accent)',
  research: 'var(--siglens-capability)',
  write: 'var(--siglens-market)',
  editor: 'var(--siglens-regulatory)',
  briefs: 'var(--siglens-society)',
  readings: 'var(--supports)',
  note: 'var(--text-3)',
  other: 'var(--separator-strong)',
};
