import { asCompare } from '../../newsletters/compare-core.ts';
import { longDay, renderMailHtml, renderMailText, type MailIssue } from '../../newsletters/layout.ts';
import type { MailImage, NewsletterMail } from '../../newsletters/types.ts';
import { issueStrap, type ItemLink, type ItemText } from './core.ts';
import { topicLabel } from './topics.ts';

// Preprint for an inbox. PURE. The whole brief is in the email and the links
// go to the paper itself, because the Atlas may be blocked on a work network.

export interface MailableIssue { day: string; items: (ItemText & { topics: string[]; links: ItemLink[]; compare?: unknown })[] }

export interface PreprintPicture { image: MailImage; papers: number }

// What the picture shows: true only beside it.
export function dotCaption(papers: number, items: number): string {
  const n = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][items] ?? String(items);
  return `Each dot is one of ${papers.toLocaleString('en-US')} papers from the past week, larger if it scored higher. The ${items === 1 ? 'yellow one is' : `${n} yellow ones are`} below.`;
}

export function preprintMail(issue: MailableIssue, origin: string, picture: PreprintPicture | null = null): NewsletterMail {
  const mail: MailIssue = {
    theme: 'blue',
    name: 'Preprint',
    dateline: longDay(issue.day),
    strap: `${issueStrap(issue.items)}.`,
    picture: picture && { image: picture.image, alt: 'Preprint', caption: dotCaption(picture.papers, issue.items.length) },
    items: issue.items.map((i) => ({
      headline: i.headline,
      points: [
        { label: 'The takeaway', text: i.takeaway, as: 'lead' },
        { label: 'Why it matters', text: i.why },
        { label: 'Yes, but', text: i.but, as: 'note' },
      ],
      compare: asCompare(i.compare),
      links: i.links.map((l) => ({ label: l.label, href: l.url })),
      tags: i.topics.map(topicLabel),
    })),
    closing: { label: 'Past Issues and Topics', href: `${origin.replace(/\/$/, '')}/research` },
  };
  return {
    issueKey: issue.day,
    subject: `Preprint: ${issue.items[0]?.headline ?? longDay(issue.day)}`,
    html: renderMailHtml(mail),
    text: renderMailText(mail),
    images: picture ? [picture.image] : undefined,
  };
}
