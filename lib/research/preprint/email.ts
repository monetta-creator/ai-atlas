import { getField, getIssueDots, getPreprintIssue } from '../../data';
import { STRIP_DAY, STRIP_H, laneStrip, preprintArt } from '../../newsletters/art';
import { pictureFor } from '../../newsletters/picture';
import type { NewsletterMail } from '../../newsletters/types';
import { dayAt, dayIndex, frontierLines } from '../frontier/core';
import { frontierNow } from '../frontier/snapshot';
import { preprintMail, type PreprintFrontier } from './mail.ts';
import { TOPICS } from './topics';

const MAP_DAYS = 28;
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// The Frontier map's part of the email: three lines on where the field
// stands, and the last four weeks as one strip picture per topic, busiest
// first. All from stored numbers; no model call. Any failure returns null and
// the email goes out as the brief alone.
export async function preprintFrontier(day: string, picks: string[]): Promise<PreprintFrontier | null> {
  try {
    const start = dayAt(day, -(MAP_DAYS - 1));
    const [standing, field] = await Promise.all([frontierNow(day), getField(day, MAP_DAYS)]);
    const chosen = new Set(picks);
    const lanes = TOPICS.map((t) => ({
      slug: t.slug, label: t.label,
      dots: field.filter((p) => p.topic === t.slug).map((p) => ({ day: dayIndex(start, p.day), score: p.score, pick: chosen.has(p.id) })),
    })).filter((l) => l.dots.length > 0).sort((a, b) => b.dots.length - a.dots.length);
    const size = { width: MAP_DAYS * STRIP_DAY * 2, height: STRIP_H * 2 };
    const drawn = await Promise.all(lanes.map(async (l) => ({ label: l.label, count: l.dots.length, image: await pictureFor(`frontier-${l.slug}`, laneStrip(l.dots, MAP_DAYS), size) })));
    return {
      lines: frontierLines(standing.now, standing.prev, picks),
      lanes: drawn.flatMap((l) => (l.image ? [{ label: l.label, count: l.count, image: l.image }] : [])),
      axis: [shortDay(start), shortDay(dayAt(start, Math.floor(MAP_DAYS / 2))), shortDay(day)],
    };
  } catch (e) {
    console.error(`[preprint] no frontier section: ${e instanceof Error ? e.message : 'failed'}`);
    return null;
  }
}

// The issue as an email: the latest published one, or a given day's. The
// picture is the week's papers as dots; without it the email still goes out.
export async function latestPreprintMail(origin: string, day?: string): Promise<NewsletterMail | null> {
  const issue = await getPreprintIssue(day ?? null);
  if (!issue?.items.length) return null;
  const dots = await getIssueDots(issue.day).catch(() => []);
  const [image, frontier] = await Promise.all([
    pictureFor('preprint', preprintArt(dots)),
    preprintFrontier(issue.day, issue.items.map((i) => i.paper_id)),
  ]);
  return preprintMail(issue, origin, image && { image, papers: dots.length }, frontier);
}
