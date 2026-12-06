'use client';

import { useFormStatus } from 'react-dom';
import FormRunStatus from '@/components/jobs/FormRunStatus';
import { generateQuestionSummaryAction } from '@/lib/actions';
import { Icon } from '@/components/ui/icons';

function Btn({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <span className="inline-flex items-center gap-2">
      <button type="submit" className="btn btn--secondary" disabled={pending} aria-busy={pending || undefined}>
        <Icon name="sparkles" />
        {pending ? 'Summarizing…' : label}
      </button>
      <FormRunStatus busyLabel="Analyzing…" feature="question_summary" calls={2} />
    </span>
  );
}

export default function GenerateSummaryButton({
  questionId,
  slug,
  label = 'Summarize State',
}: {
  questionId: string;
  slug: string;
  label?: string;
}) {
  return (
    <form action={generateQuestionSummaryAction}>
      <input type="hidden" name="question_id" value={questionId} />
      <input type="hidden" name="slug" value={slug} />
      <Btn label={label} />
    </form>
  );
}
