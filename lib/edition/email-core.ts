// PLAIN-NODE LOADABLE: the Daily Edition as a short email (scripts/
// test-newsletters.mjs). Headline, why it matters, the number, and a link to
// the outlet that reported it: never only to an Atlas page, which a work
// network may block.

import { renderMailHtml, renderMailText, longDay, safeHref, type MailIssue, type MailItem, type MailLink } from '../newsletters/layout.ts';
import type { NewsletterMail } from '../newsletters/types';
import type { EditionFrontItem, EditionPack, SavedEdition } from './types';

const EMAIL_FRONT = 6;
const EMAIL_BRIEFS = 6;

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s*—\s*/g, ', ').trim();

// The first sentence, so a two-sentence "why" reads as one line. A period
// inside a figure or an initial ("U.S.", "$3.2") does not end a sentence.
export function firstSentence(s: string): string {
  const t = clean(s);
  const re = /[.!?](?=\s+["“‘']?[A-Z0-9])/g;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const head = t.slice(0, m.index + 1);
    if (/\b(?:[A-Z]|Inc|Corp|Co|Ltd|Mr|Ms|Mrs|Dr|St|vs|No)\.$/.test(head)) continue;
    if (words(head) >= 6) return head;
  }
  return t;
}

// Where the story was reported: the item's own web link, else its cluster's
// lead article. "cnbc.com" is the label.
export function sourceFor(item: EditionFrontItem, pack: EditionPack): MailLink | null {
  const cluster = pack.clusters.find((c) => c.id === item.clusterId);
  const href = safeHref(item.goDeeperHref) ?? safeHref(cluster?.lead.url);
  if (!href) return null;
  return { label: new URL(href).hostname.replace(/^www\./, ''), href };
}

export function editionIssue(e: Pick<SavedEdition, 'day' | 'pack' | 'narrative'>, origin: string): MailIssue | null {
  const items: MailItem[] = e.narrative.front.slice(0, EMAIL_FRONT).map((f) => {
    const src = sourceFor(f, e.pack);
    return {
      headline: clean(f.headline),
      bullets: [
        { label: 'Why it matters', text: firstSentence(f.why) },
        { label: 'By the numbers', text: clean(f.numbers) },
      ],
      links: src ? [src] : [],
    };
  });
  if (!items.length) return null;
  const links = e.pack.thingsHappen.filter((t) => safeHref(t.url)).slice(0, EMAIL_BRIEFS)
    .map((t) => ({ label: clean(t.headline), href: t.url }));
  return {
    name: 'Daily Edition',
    dateline: `${longDay(e.day)}. The day in AI, ${items.length === 1 ? 'one story' : `${items.length} stories`}.`,
    items,
    more: links.length ? { title: 'Also today', links } : undefined,
    closing: { label: 'Read the full edition on the Atlas', href: `${origin}/blotter/${e.day}` },
  };
}

export function editionMail(e: Pick<SavedEdition, 'day' | 'pack' | 'narrative'>, origin: string): NewsletterMail | null {
  const issue = editionIssue(e, origin);
  if (!issue) return null;
  return { issueKey: e.day, subject: `Daily Edition: ${issue.items[0].headline}`, html: renderMailHtml(issue), text: renderMailText(issue) };
}
