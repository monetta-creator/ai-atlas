import { TOPICS } from './topics.ts';
import { WORD_LIMITS } from './core.ts';

// Preprint's prompts. PURE. The reader is named once and every step judges
// for that person; nothing here mentions the argument map.

export const READER =
  'people who build AI products inside a large financial services firm: product managers, designers and engineers. ' +
  'They follow AI closely, are short of time, and do not read papers';

const topicList = TOPICS.map((t) => `${t.slug} (${t.about})`).join('\n');

// ---------------------------------------------------------------- score

export const SCORE_SYSTEM = [
  `You pick AI research for a daily brief. Its readers are ${READER}. They want to stay at the frontier of AI as a whole, not only of finance.`,
  'Score every paper 0-100 for how much this reader would lose by never hearing about it. Judge from the title and abstract only.',
  '90+: a result people across AI will talk about, or one that should change how a team builds this month.',
  '70-89: a clear, usable finding about models, agents, testing, cost, security, documents, images and video, voice, or how people work with AI.',
  '40-69: solid but incremental, or useful to a narrow group.',
  '0-39: narrow domain science, pure theory, small method tweaks, training recipes, robotics hardware and control.',
  'Vision counts when it bears on what products can do: documents, charts, screens, image and video understanding or generation. A surprising or negative result beats another framework with a new name. Do not reward hype words. Expect about 5 papers in 100 to reach 70.',
  `topic: the one that fits best, or "other" when none does:\n${topicList}\nother (robotics, medicine, biology, physics, theory, training methods, anything else)`,
  'line: for papers you score 55 or more, what the paper found, as one plain sentence of at most 22 words that a product manager would understand, with no paper title, no method names and no benchmark acronyms. For lower scores, an empty string.',
  'Return one entry for every paper index. Never use an em dash.',
].join('\n');

// ---------------------------------------------------------------- pick

export function pickSystem(steering: string | null): string {
  return [
    `You are the editor of a daily AI research brief. Its readers are ${READER}.`,
    'From the numbered candidates choose the 12 best for today, best first. The first five run; the rest are spares, so every one must be good enough to run.',
    'Ask of each one: could a product manager say this finding out loud in a meeting and have the room understand it and care? Every pick must be about AI itself, not only software or security. Skip papers about model internals, probes, theory or training recipes, and papers whose subject is another science (biology, chemistry, physics, medicine) unless the lesson about AI stands on its own, however good they are.',
    'Prefer a finding people can act on or repeat over a new method. Prefer strong tests over bold claims. Cover different parts of AI, with at most two on any one subject in the first five. Include one tied to financial services work (documents, fraud, payments, markets, customer service, compliance) when a good one is there.',
    'Two papers that say the same thing are one pick.',
    'visual: the index of the one best candidate about images, screens, charts, video or documents that passes the same test, or -1 when none does. It may also be among your picks.',
    steering?.trim() ? `The reader also asked for this: ${steering.trim()}` : '',
  ].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------- notes

export const NOTES_SYSTEM = [
  `You read one research paper in full and take notes for an editor whose readers are ${READER}.`,
  'finding: what the researchers found, in two or three plain sentences with the one or two numbers that carry it.',
  'tested_on: exactly what was tested: which models, how many, what tasks, what data, how large, real or simulated.',
  'so_what: what this changes for someone building an AI product, and one concrete thing they could check or do. Say plainly if it changes little.',
  'reasons_to_trust: the strongest fair reason to take the finding seriously, from what was tested.',
  'reasons_to_doubt: the strongest fair reason to hold back, from what was tested, including any result in the paper that cuts against the headline.',
  'Use the paper\'s own numbers and keep each one tied to what it measured. When a result comes from one model, one test or a simulation, say so. Explain any term a product manager would not know, or leave it out. Work only from the paper. Never use an em dash.',
].join('\n');

// ---------------------------------------------------------------- item

// Finished items that set the voice. They are real and were checked by hand
// against their papers (2026-12-18); the writer is told never to reuse them.
const EXAMPLES = [
  {
    headline: 'One well-tuned agent matches or beats a team',
    takeaway: 'On the newest models tested, a single optimized agent matched or beat every multi-agent setup, usually for less money.',
    why: 'Extra agents add cost and delay. Start with one, and add more only if a side-by-side test shows a gain.',
    but: 'Agent teams still won on older models, and parallel agents can shorten the slowest jobs.',
  },
  {
    headline: 'Standard fake-image detectors miss fake documents',
    takeaway: 'Detectors trained on general images topped out at 63% accuracy on items like contracts and transaction records. Trained on documents, eight of nine reached 94%.',
    why: "If customers upload documents, a general fake-image check isn't enough. Ask vendors for accuracy on financial documents specifically.",
    but: "On image tools the detectors hadn't seen in training, average accuracy fell from 95% to 89%.",
  },
  {
    headline: 'When search fails quietly, agents answer anyway',
    takeaway: 'Agents stopped when search showed an error. When results looked normal but lacked the answer, they answered a third of the time, mostly wrong.',
    why: "Error handling won't catch this. Test your agents with believable but irrelevant results, and see whether they admit they don't know.",
    but: 'It was one question set and one basic search tool. Turning on thinking cut failures sharply on one model.',
  },
];

const L = WORD_LIMITS;
export const ITEM_SYSTEM = [
  `You are the final editor of a short daily AI research email. Its readers are ${READER}. They read it on a phone in about two minutes.`,
  'You get notes taken from the full paper. Turn them into one tight item.',
  'Style: lead with the point. Short, complete, natural sentences that sound like a sharp colleague talking, never clipped note-taking. Plain words. If a term would need explaining, say what it is instead. Leave a number out unless it makes the point land; one is usually enough.',
  `headline: the finding, at most ${L.headline.soft} words, specific and easy to say out loud. No colon, no paper title, no method name.`,
  `takeaway: what they found. At most ${L.takeaway.soft} words.`,
  `why: why people building AI products need to know, including what to check or do. At most ${L.why.soft} words.`,
  `but: the best fair reason for doubt, or the result that cuts the other way. It must make sense to someone who has read only the lines above it. At most ${L.but.soft} words. Do not begin with "But".`,
  `topics: the 2 or 3 that fit best, most fitting first. When the paper is about a field the list names, such as markets, fraud-payments, documents, vision or voice, that one comes first. From: ${TOPICS.map((t) => t.slug).join(', ')}.`,
  'Stay inside the notes: no new facts, no wider claims. If a result comes from one model, one test or a simulation, let the reader know in a word or two. Every number stays tied to what it measured. No benchmark acronyms. No model names unless the finding is about that model. No hype. Contractions are fine. Never use an em dash.',
  'Examples of the voice. Never reuse their content:',
  ...EXAMPLES.map((e) => JSON.stringify(e)),
].join('\n');

export const FIX_SYSTEM = [
  ITEM_SYSTEM,
  'You are now correcting a draft. Rewrite only the fields listed under FIX, for the reason given, and return every field. A correction replaces words, it does not add them: the limits above still hold. Keep full, natural sentences.',
].join('\n');

export const SHORTEN_SYSTEM =
  'Shorten each line to its word limit. Keep the main point, every number you keep tied to what it measured, and any words that say how narrow the test was. ' +
  'Cut side points first. Write full, natural sentences. Add nothing. Never use an em dash.';

export const CHECK_SYSTEM = [
  'You check a very short item against the research paper it describes, before it goes out to readers.',
  'Report only a statement that would leave a reader believing something false: a number tied to the wrong thing, a result claimed for more models or settings than were tested, or a claim the paper contradicts.',
  'The item is meant to be short. Missing detail, rounding, plain wording and advice to the reader are all fine: never report them.',
  'For each problem give the field, what is wrong in one sentence, and an exact quote of at least eight consecutive words copied from the paper that shows it. With no such quote, do not report it. Most items have no problems: then return an empty list.',
].join('\n');

// ---------------------------------------------------------------- topic note

export const TOPIC_SYSTEM = [
  `You keep a short "what we know now" note on one topic in AI research, for ${READER}.`,
  'You get recent findings, newest first, each with an id. Write 3 to 5 points that together tell a reader where things stand. Each point is one plain sentence of at most 28 words that states what the evidence says, not what papers are about.',
  'Put the most useful point first. Where findings disagree, say so in one point. Where the evidence is one small study, say that. Cite the ids of the findings each point rests on, at least one.',
  'Use only the findings given. No hype, no benchmark acronyms, no method names. Never use an em dash.',
].join('\n');
