import { longDay, renderMailHtml, renderMailText, type MailIssue } from '../../newsletters/layout.ts';
import type { MailImage, NewsletterMail } from '../../newsletters/types.ts';
import { issueStrap, type ItemLink, type ItemText } from './core.ts';
import { topicLabel } from './topics.ts';

// Preprint for an inbox. PURE. The whole brief is in the email and the links
// go to the paper itself, because the Atlas may be blocked on a work network.

export interface MailableIssue { day: string; items: (ItemText & { topics: string[]; links: ItemLink[] })[] }

export interface PreprintPicture { image: MailImage; papers: number }

// "Each dot is one of 3,425 papers": true only beside the picture.
export function dotStrap(papers: number, items: number): string {
  const n = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][items] ?? String(items);
  return `Each dot is one of ${papers.toLocaleString('en-US')} papers from the past week. The ${items === 1 ? 'yellow one is' : `${n} yellow ones are`} below.`;
}

export function preprintMail(issue: MailableIssue, origin: string, picture: PreprintPicture | null = null): NewsletterMail {
  const strap = `${issueStrap(issue.items)}.`;
  const mail: MailIssue = {
    theme: 'blue',
    name: 'Preprint',
    dateline: longDay(issue.day),
    strap: picture ? `${strap} ${dotStrap(picture.papers, issue.items.length)}` : strap,
    picture: picture && { image: picture.image, alt: 'Preprint' },
    marker: true,
    items: issue.items.map((i) => ({
      headline: i.headline,
      points: [
        { label: 'The takeaway', text: i.takeaway, as: 'lead' },
        { label: 'Why it matters', text: i.why },
        { label: 'Yes, but', text: i.but },
      ],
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
