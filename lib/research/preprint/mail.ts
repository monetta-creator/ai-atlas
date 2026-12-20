import { asCompare } from '../../newsletters/compare-core.ts';
import { longDay, renderMailHtml, renderMailText, type MailIssue } from '../../newsletters/layout.ts';
import type { MailImage, NewsletterMail } from '../../newsletters/types.ts';
import { issueStrap, type ItemLink, type ItemText } from './core.ts';
import { topicLabel } from './topics.ts';

// Preprint for an inbox. PURE. The whole brief is in the email and the links
// go to the paper itself, because the Atlas may be blocked on a work network.

export interface MailableIssue { day: string; items: (ItemText & { topics: string[]; links: ItemLink[]; compare?: unknown; paper_id?: string })[] }

export interface PreprintPicture { image: MailImage; papers: number }

// The Frontier map's part of the email: where the field stands in up to three
// lines, and four weeks of strong papers as one strip per topic. Optional:
// without it the email is the brief alone, as before.
export interface PreprintFrontier {
  lines: { text: string; paper?: string; question?: string; topic?: string }[];
  lanes: { label: string; image: MailImage; count: number }[];
  axis: string[];
}

export const MAP_PATH = '/research/frontier';

// What the picture shows: true only beside it.
export function dotCaption(papers: number, items: number): string {
  const n = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][items] ?? String(items);
  return `Each dot is one of ${papers.toLocaleString('en-US')} papers from the past week, larger if it scored higher. The ${items === 1 ? 'yellow one is' : `${n} yellow ones are`} below.`;
}

export function preprintMail(issue: MailableIssue, origin: string, picture: PreprintPicture | null = null, frontier: PreprintFrontier | null = null): NewsletterMail {
  const site = origin.replace(/\/$/, '');
  const map = (query: string) => `${site}${MAP_PATH}?${query}`;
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
      links: [...i.links.map((l) => ({ label: l.label, href: l.url })), ...(frontier && i.paper_id ? [{ label: 'On the map', href: map(`paper=${i.paper_id}&day=${issue.day}`) }] : [])],
      tags: i.topics.map(topicLabel),
    })),
    standing: frontier?.lines.length ? {
      title: 'On the frontier today',
      points: frontier.lines.map((l) => ({
        text: l.text,
        link: l.paper ? { label: 'See it', href: map(`paper=${l.paper}`) }
          : l.question ? { label: 'See the question', href: map(`by=questions&question=${l.question}`) }
            : l.topic ? { label: 'See the topic', href: map(`topic=${l.topic}&day=${issue.day}`) } : undefined,
      })),
    } : null,
    chart: frontier?.lanes.length ? {
      title: 'The frontier map',
      intro: 'Four weeks of the strongest papers, one row per topic and one dot per paper. The count is how many each topic drew.',
      rows: frontier.lanes, axis: frontier.axis,
      key: 'Larger and darker scored higher. Yellow ones made a brief.',
    } : null,
    closing: frontier
      ? { label: 'Open the Frontier Map', href: map(`day=${issue.day}`) }
      : { label: 'Past Issues and Topics', href: `${site}/research` },
    also: frontier ? [{ label: 'Past issues and topics', href: `${site}/research` }] : undefined,
  };
  return {
    issueKey: issue.day,
    subject: `Preprint: ${issue.items[0]?.headline ?? longDay(issue.day)}`,
    html: renderMailHtml(mail),
    text: renderMailText(mail),
    images: picture || frontier?.lanes.length ? [...(picture ? [picture.image] : []), ...(frontier?.lanes.map((l) => l.image) ?? [])] : undefined,
  };
}
