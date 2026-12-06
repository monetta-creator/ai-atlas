'use client';

import type { VerifyReport } from '@/lib/ask/deep';
import { Icon } from '@/components/ui/icons';

// The verification strip under an assistant answer: one summary line, then a
// flag line per problem. Verdicts are shown, never silently applied (the
// verifier is itself a model; only the quote/figure layer is deterministic).
// When web search ran this turn (report.webSearched), missing quotes and
// figures may live in web content the deterministic layer cannot see, so those
// lines soften to informational instead of flagging.
export default function AskVerify({ report }: { report: VerifyReport }) {
  const parts: string[] = [];
  if (report.checked === undefined) {
    parts.push('record cross-check unavailable');
  } else if (report.checked === 0) {
    parts.push('no citation-bearing statements to check');
  } else {
    parts.push(`${Math.max(0, report.checked - report.flags.length)} of ${report.checked} cited statements supported`);
  }
  if (report.quotesChecked > 0) {
    parts.push(`${report.quotesChecked - report.quotesMissing.length}/${report.quotesChecked} quotes found in records`);
  }
  if (report.numbersChecked > 0) {
    parts.push(`${report.numbersChecked - report.numbersMissing.length}/${report.numbersChecked} figures found in records`);
  }
  const verdicts = report.verdictLanguage ?? [];
  const web = report.webSearched === true;
  const flagged =
    report.flags.length > 0 ||
    verdicts.length > 0 ||
    (!web && (report.quotesMissing.length > 0 || report.numbersMissing.length > 0));

  const notes = report.flags.length + verdicts.length + report.quotesMissing.length + report.numbersMissing.length;
  const summary = parts.join(', ');
  const line = (
    <span className="ask-verify-line">
      <Icon name={flagged ? 'warning' : 'checkCircle'} size={14} />
      {summary.charAt(0).toUpperCase() + summary.slice(1)}
    </span>
  );

  return (
    <div className={`ask-verify${flagged ? ' ask-verify--flagged' : ''}`}>
      {notes > 0 ? (
        <details>
          <summary>{line}<span className="ask-verify-count">{notes} {notes === 1 ? 'note' : 'notes'}</span></summary>
          <ul className="ask-verify-notes">
            {report.flags.map((f, i) => (
              <li key={`f${i}`} className="ask-verify-flag">&ldquo;{f.excerpt}&rdquo;: {f.issue}</li>
            ))}
            {verdicts.map((v, i) => (
              <li key={`v${i}`} className="ask-verify-flag">Verdict language (the Atlas maps the debate and the reader judges): &ldquo;{v}&rdquo;</li>
            ))}
            {report.quotesMissing.map((t, i) => (
              <li key={`q${i}`} className={web ? 'ask-verify-soft' : 'ask-verify-flag'}>
                Quote not found in the records{web ? ' (web search ran, so it may come from the web)' : ''}: &ldquo;{t.length > 90 ? `${t.slice(0, 90)}…` : t}&rdquo;
              </li>
            ))}
            {report.numbersMissing.map((n, i) => (
              <li key={`n${i}`} className={web ? 'ask-verify-soft' : 'ask-verify-flag'}>
                Figure not found in the records{web ? ' (web search ran, so it may come from the web)' : ''}: {n}
              </li>
            ))}
          </ul>
        </details>
      ) : line}
      {report.beyondPresent && (
        <p className="ask-verify-soft">The Beyond the Atlas section was not checked against the records.</p>
      )}
    </div>
  );
}
