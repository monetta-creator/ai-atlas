import { getFrontierCounts, getFrontierDay, getFrontierDayBefore, getFrontierLeaders, getTopicShares, listFrontierDays, listQuestions } from '../../data';
import { q } from '../../db';
import { saveFrontierDay } from '../../mutations/frontier';
import { trendOf } from '../preprint/questions-core';
import { TOPICS } from '../preprint/topics';
import { tally, type FrontierDay } from './core';

// Where the field stood on a day: each topic's share and trend, each open
// question's tally, and the week's ringed papers. Built from stored numbers.
export async function buildFrontierDay(day: string, withQuestions = true): Promise<FrontierDay> {
  const [shares, questions, leaders, counts] = await Promise.all([
    getTopicShares(day), withQuestions ? listQuestions() : Promise.resolve(null), getFrontierLeaders(day, 7, 6), getFrontierCounts(day, 7),
  ]);
  const all = shares.reduce((t, s) => ({ recent: t.recent + s.recent, before: t.before + s.before }), { recent: 0, before: 0 });
  return {
    topics: TOPICS.map((t) => {
      const s = shares.find((x) => x.topic === t.slug) ?? { recent: 0, before: 0 };
      return { slug: t.slug, label: t.label, recent: s.recent, before: s.before, trend: trendOf(s.recent, all.recent, s.before, all.before) };
    }),
    questions: questions && questions.map((x) => ({ id: x.id, question: x.question, side_a: x.side_a, side_b: x.side_b, ...tally(x.papers) })),
    frontier: leaders.map((l) => ({ id: l.id, topic: l.topic, score: l.score, line: l.line })),
    counts,
  };
}

// Written when an issue publishes; the same day again replaces itself.
export async function saveTodaysFrontier(day: string): Promise<void> {
  await saveFrontierDay(day, await buildFrontierDay(day));
}

// Today's standing and the one before it, for "what moved". A day with no
// stored snapshot is built on the spot.
export async function frontierNow(day: string): Promise<{ now: FrontierDay; prev: FrontierDay | null }> {
  const [stored, prev] = await Promise.all([getFrontierDay(day), getFrontierDayBefore(day)]);
  return { now: stored ?? (await buildFrontierDay(day)), prev };
}

// Fill in the issue days that passed before snapshots existed. Questions are
// left out: how they stood on those days was never recorded.
export async function rebuildFrontierDays(): Promise<{ written: number }> {
  const have = new Set(await listFrontierDays());
  const days = (await q<{ day: string }>(`select to_char(day, 'YYYY-MM-DD') as day from preprint_issues where status = 'published' order by day`)).map((r) => r.day);
  let written = 0;
  for (const day of days) {
    if (have.has(day)) continue;
    await saveFrontierDay(day, await buildFrontierDay(day, false), true);
    written += 1;
  }
  return { written };
}
