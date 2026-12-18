import { longDay, renderMailHtml, renderMailText, type MailIssue } from '../newsletters/layout.ts';
import type { MailImage, NewsletterMail } from '../newsletters/types.ts';
import type { Standing } from '../newsletters/art.ts';
import { CITE_RE, likelihoodBand, type IssueBrief, type Judgment, type SavantStory } from './story-types.ts';

// Savant for an inbox. PURE. The answer is in the email: the title, the dek
// and every judgment with the sources it rests on, linked. The reasoning and
// the exhibits stay in the issue, which needs an access key.

type Story = Pick<SavantStory, 'title' | 'dek' | 'judgments' | 'sources' | 'readMinutes'>;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const idsIn = (md: string) => [...new Set([...md.matchAll(CITE_RE)].map((m) => m[1]))];
const MAX_LINKS = 6;

// What the picture draws: a slab per judgment, a leg per source.
export function standings(story: Pick<SavantStory, 'judgments' | 'sources'>): Standing[] {
  const grade = new Map(story.sources.map((s) => [s.id, s.grade]));
  return story.judgments.map((j) => {
    const band = likelihoodBand(j.likelihood);
    return { chance: (band.lo + band.hi) / 2, confidence: j.confidence, grades: idsIn(j.basis).flatMap((id) => grade.get(id) ?? []) };
  });
}

// One link per publisher, best grade first: "lw.com (B)".
function restsOn(j: Judgment, story: Story): { label: string; href: string }[] {
  const ids = new Set(idsIn(j.basis));
  const seen = new Set<string>();
  return story.sources.filter((s) => ids.has(s.id) && /^https?:/.test(s.url))
    .sort((a, b) => a.grade.localeCompare(b.grade))
    .flatMap((s) => {
      const host = new URL(s.url).hostname.replace(/^www\./, '');
      if (seen.has(host)) return [];
      seen.add(host);
      return [{ label: `${host} (${s.grade})`, href: s.url }];
    }).slice(0, MAX_LINKS);
}

export function savantStoryMail(
  o: { weekEnd: string; number: number; story: Story; briefs: IssueBrief[] }, origin: string, image: MailImage | null = null
): NewsletterMail {
  const url = `${origin.replace(/\/$/, '')}/savant/${o.weekEnd}`;
  const year = o.weekEnd.slice(0, 4);
  const mail: MailIssue = {
    theme: 'red',
    name: 'Savant',
    dateline: `Issue No. ${o.number}, week ending ${longDay(o.weekEnd).replace(/^\w+, /, '')}, ${year}`,
    strap: `${o.story.readMinutes}-minute read`,
    picture: image && {
      image, alt: 'Savant',
      caption: 'Each slab is a judgment standing on its sources: higher is more likely, thicker is surer, and wider legs are better sources.',
    },
    opening: { headline: o.story.title, text: o.story.dek },
    items: o.story.judgments.map((j, i) => ({
      headline: `${i + 1}. ${cap(j.likelihood)}, ${j.confidence} confidence`,
      points: [{ label: '', text: j.text }],
      links: restsOn(j, o.story),
    })),
    more: o.briefs.length ? { title: 'Also this week', links: o.briefs.map((b) => ({ label: b.title, href: `${url}#briefs` })) } : undefined,
    closing: { label: 'Read the Issue', href: url },
  };
  return {
    issueKey: o.weekEnd,
    subject: `Savant No. ${o.number}: ${o.story.title}`,
    html: renderMailHtml(mail),
    text: renderMailText(mail),
    images: image ? [image] : undefined,
  };
}
