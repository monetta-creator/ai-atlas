// Preprint's topics: the one way research is organised for a reader. PURE, no
// imports. A slug is stored on papers.brief_topic, preprint_items.topics and
// preprint_topic_notes.topic, so a slug is permanent; a label can change.

export const TOPICS = [
  { slug: 'agents', label: 'Agents', about: 'AI that takes steps on its own: planning, tools, teams of agents, and where they fail.' },
  { slug: 'agent-security', label: 'Agent security', about: 'Hijacking, data leaks and misuse of AI that can act.' },
  { slug: 'coding', label: 'Coding', about: 'AI that writes, reviews and fixes software.' },
  { slug: 'cost-speed', label: 'Cost and speed', about: 'What it costs to run AI, and what makes it cheaper or faster.' },
  { slug: 'models', label: 'Models', about: 'New models and what they can and cannot do.' },
  { slug: 'evaluation', label: 'Testing', about: 'How to tell whether an AI system works, and which tests mislead.' },
  { slug: 'documents', label: 'Documents', about: 'Reading, searching and answering from long documents, tables and forms.' },
  { slug: 'vision', label: 'Vision', about: 'Images, screens, charts and video, read or generated.' },
  { slug: 'voice', label: 'Voice', about: 'Speech, calls and live conversation.' },
  { slug: 'fraud-payments', label: 'Fraud and payments', about: 'Fake documents, scams, and AI that handles money.' },
  { slug: 'governance', label: 'Governance and trust', about: 'Oversight, audits, privacy, fairness and the rules around AI.' },
  { slug: 'data', label: 'Data and search', about: 'Training data, search and giving models the right information.' },
  { slug: 'work', label: 'People and work', about: 'How people use AI at work, and what it changes.' },
  { slug: 'markets', label: 'Markets and investing', about: 'AI for forecasting, trading, research and advice.' },
] as const;

export type TopicSlug = (typeof TOPICS)[number]['slug'];

export const TOPIC_SLUGS: readonly TopicSlug[] = TOPICS.map((t) => t.slug);

// What a scored paper can also be: outside the reader's interest. Never shown
// as a topic and never picked.
export const OTHER_TOPIC = 'other';

const BY_SLUG = new Map<string, (typeof TOPICS)[number]>(TOPICS.map((t) => [t.slug, t]));

export function isTopicSlug(v: unknown): v is TopicSlug {
  return typeof v === 'string' && BY_SLUG.has(v);
}

export function topicLabel(slug: string): string {
  return BY_SLUG.get(slug)?.label ?? slug;
}

export function topicOf(slug: string) {
  return BY_SLUG.get(slug) ?? null;
}

export const topicHref = (slug: string) => `/research/topics/${slug}`;
