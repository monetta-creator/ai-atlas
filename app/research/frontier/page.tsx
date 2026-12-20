import { isAdmin } from '@/lib/auth';
import { getFrontierDots, getFrontierLeaders, getFrontierRange, getFrontierStanding, getFrontierStats, getNavCounts, getTopicShares, listQuestions, listTopicNotes } from '@/lib/data';
import { descriptionFor } from '@/lib/page-info';
import { dayIndex, frontierLines, parseState, STRONG_SCORE, type WireDot } from '@/lib/research/frontier/core';
import { frontierNow } from '@/lib/research/frontier/snapshot';
import { trendOf } from '@/lib/research/preprint/questions-core';
import { TOPICS, TOPIC_SLUGS } from '@/lib/research/preprint/topics';
import PageTop from '@/components/PageTop';
import { Empty } from '@/components/ui';
import FrontierMap, { type TopicInfo } from '@/components/research/frontier/FrontierMap';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Frontier · Halftone', description: descriptionFor('/research/frontier') };

const longDate = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

// The Frontier map: every listed paper since scoring began, a lane per topic,
// time left to right. The address carries the view (?by, ?min, ?topic,
// ?question, ?paper, ?day, ?from, ?to), so any state can be linked: the
// Preprint email links to its own day. Public, like the rest of Research.
export default async function FrontierPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const admin = await isAdmin();
  const countsP = admin ? getNavCounts().catch(() => null) : Promise.resolve(null);
  const range = await getFrontierRange();
  const top = <PageTop pathname="/research/frontier" label="Frontier" viewer={{ admin, portal: admin }} counts={await countsP} title={<h1>Frontier</h1>} />;
  if (!range) {
    return <section className="wrap wrap--wide" style={{ paddingBottom: 100 }}>{top}<Empty icon="map" title="The map is still empty">It fills in as papers are read, every weekday morning.</Empty></section>;
  }

  const initial = parseState(sp, [...TOPIC_SLUGS]);
  const end = range.last;
  const [dots, shares, notes, questions, leaders, stats, standing, stand] = await Promise.all([
    getFrontierDots(range.first, STRONG_SCORE), getTopicShares(end), listTopicNotes(), listQuestions(), getFrontierLeaders(end, 14, 24), getFrontierStats(), frontierNow(end), getFrontierStanding(),
  ]);
  const all = shares.reduce((t, s) => ({ recent: t.recent + s.recent, before: t.before + s.before }), { recent: 0, before: 0 });
  const topics: TopicInfo[] = TOPICS.map((t) => {
    const s = shares.find((x) => x.topic === t.slug) ?? { recent: 0, before: 0 };
    return {
      slug: t.slug, label: t.label, about: t.about, recent: s.recent, trend: trendOf(s.recent, all.recent, s.before, all.before),
      points: (notes.find((n) => n.topic === t.slug)?.points ?? []).slice(0, 3).map((x) => x.text),
    };
  });
  const ringBars = TOPICS.flatMap((t) => { const b = stand.ringBars.find((x) => x.topic === t.slug); return b ? [{ label: t.label, score: b.score }] : []; });
  // The page ships the dots bare; the map fetches their text right after.
  const bare = dots.map((d): WireDot => [d[0], d[1], d[2], d[3], d[4], '']);

  return (
    <section className="wrap wrap--wide fr-page" style={{ paddingBottom: 100 }}>
      {top}
      <p className="rh-lede">Where AI research is moving, for people who build AI products. {stats.listed.toLocaleString('en-US')} papers since {longDate(range.first)}, one dot each.</p>
      <FrontierMap
        first={range.first} total={dayIndex(range.first, range.last) + 1} issueDays={range.issueDays.map((d) => dayIndex(range.first, d))}
        topics={topics} dots={bare} questions={questions} initial={initial} moved={frontierLines(standing.now, standing.prev)} leaders={leaders}
        stats={{ ...stats, first: longDate(stats.first ?? range.first), topics: TOPICS.length, ringBars }} standing={stand.ladders}
      />
    </section>
  );
}
