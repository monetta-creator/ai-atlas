// PLAIN-NODE LOADABLE: the Daily Edition as a short email (scripts/
// test-newsletters.mjs). Headline, why it matters, the number, and a link to
// the outlet that reported it: never only to an Atlas page, which a work
// network may block.

import { stripOutletSuffix } from './cluster.ts';
import { asCompare } from '../newsletters/compare-core.ts';
import { renderMailHtml, renderMailText, longDay, safeHref, type MailIssue, type MailItem, type MailLink } from '../newsletters/layout.ts';
import type { MailImage, NewsletterMail } from '../newsletters/types';
import type { EditionFrontItem, EditionMarketRow, EditionPack, SavedEdition } from './types';

export const EMAIL_FRONT = 6;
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

// What the picture shows: the month of prices, the day's stories, and the
// largest move. Without prices only the stories are drawn.
export function pictureCaption(stories: number, rows: Pick<EditionMarketRow, 'label' | 'changePct'>[]): string {
  const fan = `${stories.toLocaleString('en-US')} stories we read`;
  if (rows.length < 4) return `Each line is one of the ${fan}. The long ones are below.`;
  const top = [...rows].sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))[0];
  const move = top && Math.abs(top.changePct) >= 0.05
    ? ` Biggest move: ${top.label}, ${top.changePct > 0 ? 'up' : 'down'} ${Math.abs(top.changePct).toFixed(1)}%.` : '';
  return `A month of prices for ${['', '', '', '', 'four', 'five', 'six', 'seven', 'eight'][rows.length] ?? rows.length} AI stocks and funds meets at today, and the ${fan} fan out from it.${move}`;
}

export function editionIssue(e: Pick<SavedEdition, 'day' | 'pack' | 'narrative'>, origin: string, image: MailImage | null = null): MailIssue | null {
  const items: MailItem[] = e.narrative.front.slice(0, EMAIL_FRONT).map((f) => {
    const src = sourceFor(f, e.pack);
    return {
      headline: clean(f.headline),
      points: [
        { label: 'Why it matters', text: firstSentence(f.why) },
        { label: 'By the numbers', text: clean(f.numbers), as: 'note' as const },
      ],
      compare: asCompare(f.compare),
      links: src ? [src] : [],
    };
  });
  if (!items.length) return null;
  const links = e.pack.thingsHappen.filter((t) => safeHref(t.url)).slice(0, EMAIL_BRIEFS)
    .map((t) => ({ label: stripOutletSuffix(clean(t.headline)), href: t.url, source: t.domain }));
  const strap = `The day in AI, ${items.length === 1 ? 'one story' : `${['', '', 'two', 'three', 'four', 'five', 'six'][items.length]} stories`}.`;
  return {
    theme: 'yellow',
    name: 'Daily Edition',
    dateline: longDay(e.day),
    strap,
    picture: image && { image, alt: 'Daily Edition', caption: pictureCaption(e.pack.numbers.itemsRead, e.pack.markets?.rows ?? []) },
    items,
    more: links.length ? { title: 'Also today', links } : undefined,
    closing: { label: 'Read the Full Edition', href: `${origin}/blotter/${e.day}` },
  };
}

export function editionMail(e: Pick<SavedEdition, 'day' | 'pack' | 'narrative'>, origin: string, image: MailImage | null = null): NewsletterMail | null {
  const issue = editionIssue(e, origin, image);
  if (!issue) return null;
  return { issueKey: e.day, subject: `Daily Edition: ${issue.items[0].headline}`, html: renderMailHtml(issue), text: renderMailText(issue), images: image ? [image] : undefined };
}
