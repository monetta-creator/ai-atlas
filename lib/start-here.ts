// The "Where do I start?" dialog copy (2026-09-23). Pure, client-safe.
// Portal one-liners say what the reader GETS, not what the engine does.

export interface StartPortal {
  href: string;
  name: string;
  line: string;
  icon: string;   // key into PORTAL_ICONS
}

export const START_HERE = {
  kicker: 'Where do I start?',
  title: 'An intelligence system with a map at its core.',
  what: [
    'Halftone collects what happens in AI every weekday and places each development on a map of the argument: open questions, the stances people take, the falsifiable claims those stances rest on, and the evidence for and against each claim.',
    'It orients rather than proves. On most days the honest reading is that nothing settled, and it says so.',
  ],
  why: [
    'Confident, contradictory claims arrive daily, and every source is selling something.',
    'Search returns documents, not positions; chatbots average the disagreement away.',
    'Nobody tracks what would actually settle the argument. Halftone does: every claim carries a test.',
  ],
  different: [
    { axis: 'Returns', search: 'documents', chatbot: 'an answer', atlas: 'a position on a map' },
    { axis: 'Grounded in', search: 'whatever ranks', chatbot: 'training data', atlas: 'tracked evidence, cited' },
    { axis: 'When it is wrong', search: 'you find out later', chatbot: 'it apologizes', atlas: 'verification flags it to you' },
  ],
  portals: [
    { href: '/signals', name: 'Signal Board', line: 'Tracked AI developments, wired to the claims they touch.', icon: 'signals' },
    { href: '/newsletters', name: 'Newsletters', line: 'The Daily Edition, Preprint and Savant: the day’s news, the day’s research, and one long investigation a week.', icon: 'blotter' },
    { href: '/savant', name: 'Savant', line: 'Halftone’s own weekly research report, with a point of view and a ledger of open hypotheses.', icon: 'savant' },
    { href: '/map', name: 'Claims & Theses', line: 'The argument itself: questions, claims, evidence, and the theses tracked against them.', icon: 'claims' },
    { href: '/reports', name: 'Report Portal', line: 'Cited reports and 16:9 decks, downloadable as PDF.', icon: 'reports' },
    { href: '/datasets', name: 'Data Portal', line: 'Everything as CSV or JSON, with a documented schema.', icon: 'data' },
    { href: '/research', name: 'Research Portal', line: 'arXiv papers that bear on the debate, with findings extracted.', icon: 'research' },
    { href: '/scout', name: 'Startup Scout', line: 'Young AI companies tracked by vertical.', icon: 'scout' },
    { href: '/tooling', name: 'Tooling Monitor', line: 'The AI tool market, cataloged weekly, with build-or-buy briefs.', icon: 'tooling' },
    { href: '/education', name: 'Education', line: 'Hand-kept guides to how the machinery works, each with a 16:9 deck.', icon: 'education' },
  ] as StartPortal[],
  askLine: 'Ask anything Halftone tracks. Answers cite the records they rest on, and each answer says how much of it Halftone actually covers.',
  tourHref: '/about',
  tourLabel: 'Read the full tour',
};
