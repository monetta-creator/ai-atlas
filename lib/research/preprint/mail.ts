import { longDay, renderMailHtml, renderMailText, type MailIssue } from '../../newsletters/layout.ts';
import type { NewsletterMail } from '../../newsletters/types.ts';
import { issueStrap, type ItemLink, type ItemText } from './core.ts';
import { topicLabel } from './topics.ts';

// Preprint for an inbox. PURE. The whole brief is in the email and the links
// go to the paper itself, because the Atlas may be blocked on a work network.

export interface MailableIssue { day: string; items: (ItemText & { topics: string[]; links: ItemLink[] })[] }

export function preprintMail(issue: MailableIssue, origin: string): NewsletterMail {
  const mail: MailIssue = {
    name: 'Preprint',
    dateline: `${longDay(issue.day)}. ${issueStrap(issue.items)}.`,
    items: issue.items.map((i) => ({
      headline: i.headline,
      bullets: [
        { label: 'The takeaway', text: i.takeaway },
        { label: 'Why it matters', text: i.why },
        { label: 'Yes, but', text: i.but },
      ],
      links: i.links.map((l) => ({ label: l.label, href: l.url })),
      tags: i.topics.map(topicLabel),
    })),
    closing: { label: 'Past issues and topics', href: `${origin.replace(/\/$/, '')}/research` },
  };
  return {
    issueKey: issue.day,
    subject: `Preprint: ${issue.items[0]?.headline ?? longDay(issue.day)}`,
    html: renderMailHtml(mail),
    text: renderMailText(mail),
  };
}
