import { ONE_LINER } from '@/lib/brand';
import type { PageInfoContent } from './page-info';

// Page explainer slice B (see lib/page-info.ts for the contract and voice).
// Covers: Report Portal, Research Portal, Startup Scout, Tooling reports and
// console, Education, the About section, Costs, Pipeline, Scan, Intel,
// Ingestion, Tickets, Agent, and the dataset detail page.
export const PAGE_INFO_B: Record<string, PageInfoContent> = {
  '/reports': {
    title: 'How the Report Portal works',
    summary:
      'Grounded reports from the Halftone corpus at claim, lens, thesis, and whole-corpus granularity: cited, synthesized, and downloadable as branded PDFs.',
    sections: [
      {
        heading: 'Five report families',
        body: 'Generated sheets cover one claim, one lens, or all of Halftone, drafted on demand from the console below. Period reports compile a date range across the Signal Board. Thesis reports track one investment thesis against the map. The Daily Edition, the Monday tooling entrants report, and the weekday company intel deck are the four kinds that auto-publish; the intel deck stays access-key holders and admin only, since it names tracked companies. Period reports are public on save; everything else is a human publish.',
      },
      {
        heading: 'The citation gate',
        body: 'Every narrative is drafted over a frozen data pack computed from the database first. Before it ships, every citation in it is checked against that pack: one the pack cannot vouch for is stripped and the drop recorded. The check runs again at save and at render, so an edited or stale report cannot smuggle a citation back in.',
      },
      {
        heading: 'Publishing is the gate',
        body: 'A generated sheet is a draft until an admin publishes it, except the three auto-publishing kinds (the Daily Edition, the Monday tooling entrants report, and the weekday company intel deck), which go public when they run. The intel deck still stays behind an access key or the admin session even once published, since it names tracked companies. Guests see published reports only; admins and, for the four tooling report kinds, portal keyholders can read a draft. Each row expands to a preview (a text abstract plus deterministic stats) before committing to the full read.',
      },
    ],
  },
  '/intel/deck': {
    title: 'Company intel deck',
    summary:
      "Every weekday at 16:20 UTC the Intel Desk's collected items, extracted facts, filings, and metric moves for each tracked company become a 16:9 deck: a one-line cited read per company plus a cross-company front.",
    sections: [
      {
        heading: 'Auto-published, access-key gated',
        body: 'The deck publishes the moment it generates, no human step. It never goes fully public: an access key or the admin session is required, since it names the companies the desk tracks.',
      },
      {
        heading: "What is in a company's read",
        body: "One cited sentence per company, drawn from that day's collected items, extracted facts, filings, and metric moves, plus a front page ranking the day's biggest movers across the whole registry.",
      },
    ],
  },
  '/reports/period': {
    title: 'How the period generator works',
    summary:
      'Compile a period intelligence report from the Signal Board: pick a date range and the lenses to cover, generate the narrative, edit it, and save or export to PDF.',
    sections: [
      {
        heading: 'The pipeline',
        body: 'buildReportData assembles the data half first (evidence counts, signal stats, touched claims) for the chosen range and lenses. One model call narrates each lens, then a synthesis pass ties them together in an analyst voice. Nothing is saved until you save it.',
      },
      {
        heading: 'No publish gate',
        body: 'Unlike a generated sheet, a saved period report is public the moment it is saved: there is no separate publish step. Review the narrative in the editor before saving if it should not go out yet.',
      },
    ],
  },
  '/research': {
    title: 'How Research works',
    summary:
      'Preprint, a short daily brief on the AI papers worth knowing about, with every paper, topic and past issue behind it.',
    sections: [
      {
        heading: 'How papers are chosen',
        body: 'Every weekday Halftone reads the titles and abstracts of new AI papers on arXiv, across language, learning and vision. A model scores each one for a single reader: someone who builds AI products at a financial firm and does not read papers. About five make the brief, never more than two on one topic.',
      },
      {
        heading: 'How an item is written',
        body: 'A model reads the full paper, takes notes, and writes three bullets: the takeaway, why it matters, and the best reason to doubt it. A second pass checks the bullets against the paper, and code rejects any number the paper does not contain. No person reviews an item before it is published, so open the paper before you rely on it.',
      },
      {
        heading: 'Preprints are early',
        body: 'A preprint is a paper posted before other researchers have reviewed it. Many are later changed, and some turn out to be wrong. The third bullet is there to help you judge how far to trust each one.',
      },
      {
        heading: 'What the research is arguing about',
        body: 'About once a week a model picks out questions that recent papers disagree on, and a second, stronger model decides which answer each paper supports. Code drops any question without at least two papers on both sides. Counting papers is a rough guide: one careful study can outweigh several small ones, so open the list and read the reasons.',
      },
      {
        heading: 'The field by topic',
        body: 'Every dot is one of the strongest papers of the past four weeks, placed by topic and day. A topic is marked as picking up or cooling only when its share of strong papers has moved more than chance would explain. Each topic page opens with a short note on what the recent evidence says, rewritten about once a week.',
      },
    ],
  },
  '/research/frontier': {
    title: 'How the Frontier map works',
    summary:
      'Every paper Preprint has listed, as a map: a row per topic, time from left to right, one dot per paper. It shows where AI research is moving for people who build AI products.',
    sections: [
      {
        heading: 'Reading it',
        body: 'A bigger, darker dot scored higher. Yellow dots were chosen for a daily brief. A ringed dot is at the frontier: strong, near the top of its own topic, and unlike the work that came before it. The How This Works button on the page explains each of these in full.',
      },
      {
        heading: 'Moving around',
        body: 'Drag sideways to move through time. Pinch, or use the plus and minus buttons, to zoom from the whole record down to a single week. Far out, a dot stands for a topic\'s whole week. Choose a dot to read the paper beside the map, with the nearest earlier work joined to it by lines.',
      },
      {
        heading: 'Topics and questions',
        body: 'Topics shows the 14 subjects Preprint files papers under. Questions shows the open questions the research is arguing about, with each paper above or below the line for the answer it supports.',
      },
      {
        heading: 'What it is not',
        body: 'It is not a map of all AI research. Papers are scored for one kind of reader from their summaries, by a model, with no person checking. Robotics, theory and training methods are left off on purpose.',
      },
    ],
  },
  '/scout': {
    title: 'How Startup Scout works',
    summary:
      'Young AI companies tracked as acquisition candidates, organized by vertical. Each profile carries what the company does, the AI tech itself, and a running event timeline.',
    sections: [
      {
        heading: 'The funnel',
        body: 'Discovery runs by vertical against a curated query set, screening for young companies (founded within about six years, pre-seed through Series B). A scoring agent rates each candidate pursue, watch, or pass against an editable rubric before a human review decision tracks or dismisses it.',
      },
      {
        heading: 'What guests see',
        body: 'Only tracked companies are public; a company still in the queue is not shown, since a public "pursue" chip on a named startup would disclose acquisition intent. Access-key holders additionally see queued profiles, the agent read, and can add a target or run research on any visible company.',
      },
      {
        heading: 'Research on a profile',
        body: 'A one-off steering note, a web intelligence sweep, and document upload (browser-extracted text, never the file) all merge into the company’s dossier monotonically: later writers never clobber earlier ones. Facts fill only what is null; a human edit always wins.',
      },
    ],
  },
  '/scout/console': {
    title: 'How the Scout console works',
    summary:
      'The working side of Startup Scout: review discovered companies, add candidates by hand, tend the verticals.',
    sections: [
      {
        heading: 'Run and agent',
        body: 'One discovery batch per vertical per run, deduped globally by domain and name, never re-queuing a dismissed company. The scoring agent runs in 10-company chunks against the editable rubric in prefs.',
      },
      {
        heading: 'Queue, adds, verticals',
        body: 'The review queue sorts pursue-first by the agent’s confidence. Companies can be added manually here or land through the public research panel’s add-target action. Verticals are registry rows carrying their own discovery query templates.',
      },
    ],
  },
  '/tooling/reports': {
    title: 'How tooling reports work',
    summary:
      'Generate a category landscape, a build-or-buy brief, the week’s new entrants, or a feature-steal sheet from the AI Tooling Monitor catalog.',
    sections: [
      {
        heading: 'Four kinds',
        body: 'A category landscape and a build-or-buy brief are generated on demand from the catalog. The weekly new-entrants report runs every Monday and auto-publishes. A feature sheet lists who ships what, for stealing ideas. All four are grounded in the catalog and citation-gated.',
      },
      {
        heading: 'Who can generate one',
        body: 'Guests see the shelf of published tooling reports only. Generating a report is a live model call, so it sits behind an access key or the admin session; a visitor with neither sees an inline unlock instead of a login bounce.',
      },
    ],
  },
  '/tooling/console': {
    title: 'How the Tooling console works',
    summary:
      "The AI Tooling Monitor's operating surface: weekly runs, the big one-time pull, prefs, curation, datasets, and history.",
    sections: [
      {
        heading: 'The weekly engine',
        body: 'Every Monday: discover per category, hydrate, enrich, score against the rubric, then finish, sweep vendor feeds for events, deep-dive high-fit entrants, and publish the entrants report. A separate one-time pull enumerates leaders and emerging players per category on demand.',
      },
      {
        heading: 'Curation and datasets',
        body: 'Scored products land cataloged or parked by threshold; a human decision is sticky and is never overwritten by a later run. Three key-gated datasets (products, events, features) and the public catalog dataset ship with a generated importer handoff doc.',
      },
    ],
  },
  '/education': {
    title: 'How the Education hub works',
    summary:
      'Guides worth keeping: things learned along the way, written up properly and given a permanent home. Not a feed, a shelf.',
    sections: [
      {
        heading: 'What a guide is',
        body: 'Each guide is hand-written and checked into the codebase as a component, not stored in the database or uploaded through a form. A guide can ship an optional 16:9 deck version of the same material.',
      },
    ],
  },
  '/about': {
    title: 'How the About section works',
    summary: ONE_LINER,
    sections: [
      {
        heading: 'The map’s shape',
        body: 'A question holds two to four stances, each stance rests on claims, and every claim carries a test: what would have to be true to stop believing it. Evidence attaches to claims as supporting or contradicting. A private layer holds the author’s confidence and reasons; the public view is the same map with that layer stripped.',
      },
      {
        heading: 'What the rest of this section covers',
        body: 'Inside Halftone tours every portal. How it works covers the schema rules that enforce falsifiability, how material comes in, and how Ask finds things. Where it fails is an honest account of what the tool does not do. Data handling says where the data comes from, which outside services process it, what is stored, and who can see what. Glossary defines every term, and Why bespoke makes the case for a purpose-built system over a general chatbot or a commercial platform.',
      },
    ],
  },
  '/about/inside': {
    title: 'About: Inside Halftone',
    summary: 'A tour of every portal: what each does, what it looks like, and the pages inside it.',
    sections: [
      {
        heading: 'One section per portal',
        body: 'In the rail’s own order, each portal gets its summary, a plain paragraph on what it does, the pages inside it a reader can open, and a screen grab where one exists.',
      },
    ],
  },
  '/about/how-it-works': {
    title: 'About: How it works',
    summary: 'The rules between a model and the page, how material comes in, and how Ask finds things, in three groups on one page.',
    sections: [
      {
        heading: 'What is enforced',
        body: 'A claim must carry a test unless it is tagged a frame. Claims belong to exactly one domain, so a finding in one cannot quietly move another; a bridge-claim makes a genuine cross-domain link explicit and testable on its own. Evidence is recorded as supporting or contradicting, both counted equally, and a one-sided claim is flagged, not resolved.',
      },
      {
        heading: 'The human gate',
        body: 'The model proposes and never commits: it never sets a reliability prior, never writes evidence, never moves a confidence. Every generated narrative passes a citation gate at generation, save, and render, so a link the underlying data cannot vouch for is always stripped.',
      },
      {
        heading: 'How Ask finds things',
        body: 'A word search and a meaning search over the records, merged and budgeted, a lane decision, and a citation check; Ask also reads Halftone’s own reports when one already covers the question.',
      },
    ],
  },
  '/about/where-it-fails': {
    title: 'About: Where it fails',
    summary: 'What the tool does not do, what is not built yet, and the honest ways it can still be wrong.',
    sections: [
      {
        heading: 'One person, one lens',
        body: 'This is one author’s map: one lens in the deep argument map, one person’s confidence judgments, updated only when the author runs a pipeline or adds something by hand. Nothing polls or auto-updates the map itself.',
      },
      {
        heading: 'Where it can still be wrong',
        body: 'Some reports publish on a schedule with no one reading them first, retrieval measurably misses about one question in seven, and the name scrub for guests is a list match, not understanding. The guardrails reduce the obvious failure modes; they do not remove them.',
      },
    ],
  },
  '/about/glossary': {
    title: 'About: Glossary',
    summary: 'Every term defined: question, stance, claim, test, frame, bridge-claim, and the rest.',
    sections: [
      {
        heading: 'How to use it',
        body: 'One definition per term, in the order the map builds: question, stance, claim, test, frame, domain, bridge-claim, evidence, source, confidence, rationale, and on through the Signal Board, research, and Scout vocabulary.',
      },
    ],
  },
  '/about/data-handling': {
    title: 'About: Data handling',
    summary:
      'Where the data comes from, which outside services process it, what is stored and for how long, what counts as personal data here, and who can see what.',
    sections: [
      {
        heading: 'A personal project, public by URL',
        body: 'The site runs on the maintainer’s own hosting accounts and is not an employer system or any organization’s official view. Every engine reads public sources only, and the text it collects is sent to outside model, search, and fetch providers whose own retention terms apply.',
      },
      {
        heading: 'Kept indefinitely, three access tiers',
        body: 'Full article text, filings, paper text, extracted facts, and report packs are stored with no retention limit or deletion job; archiving hides, it does not delete. A guest sees the public layer, an access key or a member sign-in unlocks Ask and the key-gated datasets, and the admin (password plus an authenticator code) sees the personal layer and the consoles. Do not enter confidential information into Ask, uploads, or forms.',
      },
    ],
  },
  '/about/why-bespoke': {
    title: 'About: Why bespoke',
    summary:
      'What this does that a general chatbot cannot, where it stands against commercial enterprise research platforms, and why every layer of it is changeable.',
    sections: [
      {
        heading: 'Against a chatbot',
        body: 'A general chatbot starts from zero every conversation. This system’s collection is continuous and compounding: each day’s sweep lands in a permanent, deduplicated record with provenance, and a question today is answered from everything gathered so far, cited back to the original documents.',
      },
      {
        heading: 'Against commercial platforms',
        body: 'Commercial research platforms are one-size-fits-all by construction. Every layer here (what to track, what to ask, what to tag, which models, how much to spend, what ships) is an editable row or a deploy, not a vendor request, and exports carry standard identifiers so licensed data can still be joined on top.',
      },
    ],
  },
  '/about/architecture': {
    title: 'About: Architecture',
    summary: 'The stack, the data model, the load-bearing constraints, and the file map, for a reader who wants the mechanism.',
    sections: [
      {
        heading: 'Why this page is unlisted',
        body: 'Architecture renders at its own URL but appears in no nav or hub: it is written for a technical reader who lands on it directly, not part of the guided About tour.',
      },
    ],
  },
  '/costs': {
    title: 'How the costs console works',
    summary:
      'The whole running cost of the system: fixed platform subscriptions plus every metered model call the app makes, priced from the active rate card and frozen at call time.',
    sections: [
      {
        heading: 'Fixed plus metered',
        body: 'Fixed platform subscriptions are config edited here when a subscription changes. Metered spend is every Anthropic and OpenRouter call, priced against the rate card active at call time and rolled up by subsystem and by cron job.',
      },
      {
        heading: 'The forecast',
        body: 'Spend forecasts use a 14-day zero-filled daily mean times 30, not a cumulative run-rate, so a quiet week does not overstate the month-end projection.',
      },
    ],
  },
  '/pipeline': {
    title: 'How the discovery pipeline works',
    summary:
      'Discover, triage, and analyze candidate developments into draft signals for the Signal Board.',
    sections: [
      {
        heading: 'The daily run',
        body: 'Weekday discovery runs lens query batches over Tavily (LLM-free) plus a lens-agnostic breaking-events sweep, checkpointed so each unit fits well inside the function budget. Triage runs on the cheap utility model (Claude Sonnet when OpenRouter is not configured); analysis runs on Claude Sonnet by default, or on the OpenRouter models picked in the console for a per-candidate analysis A/B.',
      },
      {
        heading: 'Coverage and text',
        body: 'A post-run coverage check re-derives the window’s biggest developments independently and flags any this run may have missed, advisory only. The text-guard panel audits that every published signal still carries its retained source text and can refetch what is missing.',
      },
    ],
  },
  '/scan': {
    title: 'How the External Scan works',
    summary:
      'The daily outside-the-firewall sweep: press feeds and topic web searches, hydrated to full text and lightly enriched. The output that matters is one JSON file per day.',
    sections: [
      {
        heading: 'The sweep',
        body: 'Weekday runs (Monday also covers the weekend) pull press feeds and Tavily news search per topic, fetch full text, and enrich each item with a cheap model: summary, taxonomy tags, entities, and a source-reliability tier.',
      },
      {
        heading: 'What ships',
        body: 'The day’s items publish as the key-gated external-scan dataset; every published signal ships in the same row shape as signals-export, so one importer ingests both. The console carries the day grid, health panel, topic registry, and the importer handoff doc.',
      },
    ],
  },
  '/intel': {
    title: 'How the Intel Desk works',
    summary:
      'A daily company-intelligence sweep: press feeds, rotating web search, and EDGAR filings across a curated registry, hydrated to full text and enriched into structured facts and tags. The output that matters is four key-gated datasets.',
    sections: [
      {
        heading: 'The registry and the sweep',
        body: 'Companies are tiered (self, card issuer, consumer bank, fintech, tech platform, wildcard) in a registry seeded outside the public repo. Each weekday run cycles feeds, search, and SEC filings across a 3-day company ring; Monday runs also pull XBRL, FDIC, and CFPB metrics and close with a per-company dossier synthesis.',
      },
      {
        heading: 'Four datasets',
        body: 'intel-items mirrors external-scan’s column shape; intel-companies, intel-facts, and intel-metrics round out the registry, the extracted facts, and the metrics warehouse. All four are key-gated, with a generated importer handoff doc.',
      },
    ],
  },
  '/ingestion': {
    title: 'How the ingestion ledger works',
    summary: "The system's standing intake of the outside world, measured live, and what scaling it means.",
    sections: [
      {
        heading: 'What is measured',
        body: 'Today’s items and spend, the trailing 14-day corpus growth, and the full corpus retained to date: documents, characters, published signals, facts, and metric values, queried live from the three engines (scan, pipeline, intel).',
      },
      {
        heading: 'The 1000x question',
        body: 'A thought experiment on what scaling this intake a thousand times over would cost and require, worked out on the live numbers above and pinned to enterprise-platform subscription prices rather than a human baseline. The full argument is in the linked story deck.',
      },
    ],
  },
  '/tickets': {
    title: 'How the ticket desk works',
    summary: 'The feedback box: bugs found and features wished for, filed from the rail dialogs.',
    sections: [
      {
        heading: 'Where tickets come from',
        body: 'The "Report a bug" and "Request a feature" dialogs in the rail post to the public ticket intake, which is validated and rate-limited in-route. Screenshots are optional and downscaled client-side before upload.',
      },
      {
        heading: 'Working the queue',
        body: 'Each ticket carries a status (open, in progress, resolved, declined), an admin note, and up to three screenshots. Filters narrow by kind or status; open tickets lead the list by default.',
      },
    ],
  },
  '/access': {
    title: 'How the access console works',
    summary: 'Who holds an access key, who is asking for one, and what each key has pulled. Keys are per person, expire on a date, and can be renewed or revoked here.',
    sections: [
      {
        heading: 'Requests',
        body: 'The public request form posts here with a name, a work email, and a reason. Approving issues a key, emails the holder a one-link sign-in, and links the request to the key. Declining closes the request; nothing is deleted.',
      },
      {
        heading: 'Keys',
        body: 'Each key is shown once at issuance and stored only as a hash, so a lost key means a new one. A key carries its own daily Ask budget and call cap, an expiry date (90 days by default), and a last-used stamp. Renewal extends from the later of today and the current expiry; revocation is immediate and keeps the usage history.',
      },
      {
        heading: 'Usage',
        body: 'Every dataset pull, schema read, Ask turn, natural-language query, deck view, and saved view is logged against the key that made it, with today\'s model spend beside it. Anonymous public downloads are not logged. The legacy shared key still works and logs without a key.',
      },
    ],
  },
  '/newsletters': {
    title: 'The three newsletters',
    summary: 'The Daily Edition, Preprint and Savant: the day’s AI news, the day’s AI research, and one long investigation a week. Open a cover to read the latest issue.',
    sections: [
      {
        heading: 'The covers',
        body: 'Each picture is drawn from that issue’s own data. The Daily Edition: a month of AI stock prices meets at today, and the day’s stories fan out from it. Preprint: every new paper is a dot, bigger when it scored higher, and the yellow ones are in the issue. Savant: each judgment is a slab standing on its sources, higher when it is more likely and thicker when Savant is surer.',
      },
      {
        heading: 'Who can read them',
        body: 'The Daily Edition and Preprint are open to everyone. Savant shows its title and contents to everyone, and the full issue to anyone with an access key.',
      },
      {
        heading: 'By email',
        body: 'Each issue is also emailed, in full, to the people the maintainer has added.',
      },
    ],
  },
  '/newsletters/people': {
    title: 'How sending works',
    summary: 'Who gets Halftone email, which newsletters each person gets, and whether the last one arrived.',
    sections: [
      {
        heading: 'People',
        body: 'Only the admin adds someone. Each person has a switch per newsletter: Preprint on weekday mornings, the Daily Edition on weekdays at midday, Savant on Fridays. Pause stops everything for one person without losing their choices. Remove forgets them, deliveries included.',
      },
      {
        heading: 'Sending',
        body: 'Each newsletter sends itself when its issue is published, one email per person and never the same issue twice. A failed delivery is tried again when the issue next runs, up to three times. Send Test mails the latest issue to one person right away.',
      },
      {
        heading: 'Unsubscribing',
        body: 'Every email carries an unsubscribe link and works with the button most mail apps show. Opening the link changes nothing until the person confirms, because some mail scanners open every link. Someone who unsubscribed stays off the list even if their address is added again; Resubscribe is there for when they ask to come back.',
      },
      {
        heading: 'Setup',
        body: 'Sending needs an email service key and a sending domain verified with that service. Until the domain is verified, only the owner of the email account can receive anything.',
      },
    ],
  },
  '/datasets/briefcase': {
    title: 'How the Briefcase works',
    summary:
      'Company context you can carry to a model that cannot reach Halftone: everything public Halftone holds about a tracked company, compiled into markdown a model can read and rows a search index can load. Grab a competitor\'s pack before a working session in Claude or Gemini and the model starts with the record instead of its memory.',
    sections: [
      {
        heading: 'How to use a pack',
        body: 'Working in a chat model: open a new conversation, attach or paste the Base file, then ask. The model now answers from a cited record of the company, with a numbered source list it can point you to. For a longer piece of work, attach the Brief instead, or put Base in a project\'s standing instructions or knowledge so every conversation starts with it. Building a tool: load the Sections file into your own search index; each row is a self-contained section with its sources. Comparing companies: attach two or three Base files at once and ask across them. Download all packs as one zip from the top of the page.',
      },
      {
        heading: 'Three files per company',
        body: 'Base is about 10,000 tokens, sized to sit in every prompt. Brief is about 50,000 tokens, for one deep task on a model that reads long context well. Sections is the whole pack as rows of about 2,000 tokens each, for full-text and vector search.',
      },
      {
        heading: 'What is in a pack',
        body: 'A cited profile and timeline where a public record has been built, public metrics, a peer table, extracted facts, recent developments, and the record itself: filings, papers, patents, news. Every statement carries the URL it came from and every figure is rendered by code from a public data series.',
      },
      {
        heading: 'What a model wrote',
        body: 'The profile, the timeline and the weekly section briefs are model-written from cited records. Briefs sit under a label that says so, keep only links to their own section\'s sources, and lose any sentence that states a figure the section does not. Read them as orientation and cite the records.',
      },
      {
        heading: 'Deep and light',
        body: 'A deep pack has a backfilled public record behind it. A light pack is built from the Intel Desk\'s recent news, facts and metrics only, and says so at the top.',
      },
      {
        heading: 'When packs change',
        body: 'Packs are rendered from the live rows at the moment you download, so a pack is as fresh as the engines that feed it: the Intel Desk each weekday, the public record when its backfill is rerun. The section briefs are rewritten by a model every Monday; each card shows when its data and its briefs last changed.',
      },
      {
        heading: 'Public records only',
        body: 'Everything in a pack comes from public sources with its URL. Nothing confidential enters Halftone, and a pack is not a substitute for the primary document: when a pack and a filing disagree, the filing is right.',
      },
    ],
  },
  '/datasets/request': {
    title: 'Requesting an access key',
    summary: 'An access key unlocks the key-gated datasets, the natural-language query builder, and the Ask chat on this site. Ask for one here; the maintainer reviews each request by hand.',
    sections: [
      {
        heading: 'What you get',
        body: 'A personal key, sent to your work email as a one-link sign-in, with a daily budget for the model-backed features. Public datasets and reports need no key at all.',
      },
      {
        heading: 'What is kept',
        body: 'Your name, email, and reason, plus a hashed form of your network address for abuse review. Once a key is issued, its use is logged against the key so the maintainer can see what the portal is being used for. Nothing you type into Ask is stored on the server.',
      },
      {
        heading: 'Expiry and renewal',
        body: 'Keys expire after a set period and can be renewed by the maintainer without a new request. An expired key keeps your saved views.',
      },
    ],
  },
  '/agent': {
    title: 'How the Halftone Agent works',
    summary: 'The resident operator: what is slipping, what it did, what needs your tap.',
    sections: [
      {
        heading: 'Checks and tiers',
        body: 'A registry of SQL sensors watches the system across domains, each with a tiered remedy: some issues page for a look, others the agent can act on directly within its daily budget.',
      },
      {
        heading: 'The daily brief',
        body: 'A generated daily brief summarizes what moved and what needs attention; the sidebar tracks today’s spend against the daily cap and the archive of past briefs.',
      },
    ],
  },
  '/ops': {
    title: 'How Operations works',
    summary: 'Every background job at a glance, arranged as a customizable widget board and refreshed every minute: what ran, what is running, what is next, what failed.',
    sections: [
      {
        heading: 'A board, like the lobby',
        body: 'Today’s timeline, the job cards by family, the 14-day history grid, background work, the Halftone Agent, Savant’s week, spend by feature, and the model-run registry are each a widget. Customize reorders, adds, or removes them the same way the lobby board does; the layout is saved per board, not per visit.',
      },
      {
        heading: 'One registry, every cron',
        body: 'Every /api/cron/* entry in vercel.json is declared once in lib/ops/registry.ts, grouped into a logical job (an engine’s primary run plus its sweep siblings, a single-shot publisher, the hourly agent tick). A schedule can never go unlisted here: a test checks the registry against vercel.json directly.',
      },
      {
        heading: 'Refreshed every minute',
        body: 'The page renders once; a quiet client island calls router.refresh() every 60 seconds while the tab is visible, which re-reads every widget’s data on the server rather than polling a single status endpoint.',
      },
    ],
  },
  '/reports/[id]': {
    title: 'About this period report',
    summary: 'A saved period report: a fortnight or custom-range narrative compiled from the Signal Board, public once saved.',
    sections: [
      {
        heading: 'No publish gate',
        body: 'A period report is public the moment it is saved: there is no separate publish step, unlike a generated sheet. The branded PDF mirrors this same read view.',
      },
    ],
  },
  '/reports/sheet/[id]': {
    title: 'About this generated report',
    summary: 'A generated report: one claim, one lens, all of Halftone, one of the four tooling reports (landscape, build-vs-buy brief, new entrants, features), citation-gated against the live corpus.',
    sections: [
      {
        heading: 'Draft until published',
        body: 'Public once published, admin-only as a draft. The tooling entrants report publishes on its own when it runs. The four tooling report kinds add one exception: a portal keyholder may also read a draft, since that console never auto-publishes a landscape, brief, or features report.',
      },
      {
        heading: 'The citation gate',
        body: 'Every link in the narrative was checked against the frozen data pack it was drafted over, at generation, at save, and again at render, so an edited or stale report cannot smuggle a citation back in.',
      },
    ],
  },
  '/research/settings': {
    title: 'How research settings work',
    summary: 'What the daily brief looks for, whether it runs, and what the last runs did.',
    sections: [
      {
        heading: 'What it looks for',
        body: 'Say in plain words what you want more or less of. The model that picks the day\u2019s papers reads it along with its standing instructions.',
      },
      {
        heading: 'The daily run',
        body: 'On weekday mornings the engine pulls new papers, scores them, writes and emails the brief, and then adds full findings for the best ones. If arXiv refuses, it tries again at the next window, and the next run reaches back over anything missed.',
      },
    ],
  },
  '/research/[id]': {
    title: 'How a paper page works',
    summary: 'One paper, plainest first: the short version, then the detail, then the authors\u2019 own abstract.',
    sections: [
      {
        heading: 'The short version',
        body: 'Papers that made the daily brief carry its three bullets. Others show one plain sentence written from the abstract.',
      },
      {
        heading: 'The detail',
        body: 'What was tested, how big the effect is, what the authors concede, and what a skeptic would say, written by a model from the paper\u2019s text. Not every paper has it.',
      },
      {
        heading: 'On the Argument Map',
        body: 'Where a paper bears on a claim Halftone follows, the link is at the bottom. It is a pointer only: a paper never counts as evidence on the map by itself.',
      },
    ],
  },
  '/research/threads/[slug]': {
    title: 'About a research thread',
    summary: 'A frontier question and its living synthesis, revised as tracked papers land, with its papers grouped by how each one relates.',
    sections: [
      {
        heading: 'The living synthesis',
        body: 'Model-maintained and admin-triggered, every rewrite is preserved in a revision trail. The synthesis and paper groupings are public; the update button, placement rationales, and revision history stay admin.',
      },
    ],
  },
  '/scout/[id]': {
    title: 'About a company profile',
    summary: 'A tracked or queued acquisition candidate: what it does, the AI tech itself, and a running event timeline.',
    sections: [
      {
        heading: 'Public once tracked',
        body: 'A profile is public only once a human has tracked it; a company still in the review queue 404s for guests, since a public signal of intent on a named startup would tip the company off. Access-key holders see queued profiles and can run research on them.',
      },
      {
        heading: 'Agent read, admin only',
        body: 'The verdict, the five rubric scores, and the reasoning behind them are recommend-only and never shown to a guest or portal keyholder, only to an admin doing the review.',
      },
    ],
  },
  '/tooling/[slug]': {
    title: 'About a product page',
    summary: 'A cataloged AI tool: facts, features, a machine-read dossier, an agent fit read, deep dive, and its event timeline.',
    sections: [
      {
        heading: 'Reading the page',
        body: 'Facts (deployment, pricing, founding, funding, integrations, compliance claims) sit above the feature tag list and the model-written dossier summary. Access-key holders additionally see the agent’s fit read and can trigger a deep dive; admins get review controls, tools, and the fact-editing form.',
      },
      {
        heading: 'Human edits win',
        body: 'Every automated write (enrichment, scoring, the deep dive) fills in only what is missing; a human fact edit is never overwritten by a later run.',
      },
    ],
  },
  '/education/[slug]': {
    title: 'About this guide',
    summary: 'A standalone guide, written up in house style and given a permanent home, with an optional 16:9 deck version.',
    sections: [
      {
        heading: 'Code, not a database row',
        body: 'Each guide is a component checked into the codebase, not an uploaded document, so it reads as edited prose rather than a feed item.',
      },
    ],
  },
  '/datasets/schema': {
    title: 'About the schema map',
    summary:
      'Every table in the live database, grouped by subsystem, with its columns, foreign keys, access tier, and the datasets that read it. Never a row of application data, only structure.',
    sections: [
      {
        heading: 'What it shows',
        body: 'One card per subsystem (the argument map, the Signal Board and discovery pipeline, each engine, the report families, and the rest), each listing its tables by row count. Foreign keys aggregate into curved lines between groups, weighted by how many columns cross that boundary. Click a table to open its column list, foreign keys, and which datasets read it.',
      },
      {
        heading: 'The access-tier legend',
        body: 'Public means the table\'s published layer is readable by guests, even if a fuller version needs a key or the admin session. Key-gated means it ships only in the key-gated datasets or portal surfaces. Admin only means it never leaves the server: working queues, run checkpoints, prefs singletons, and the personal layer (confidence, rationales, priors) all live here.',
      },
    ],
  },
  '/datasets/[slug]': {
    title: 'About this dataset',
    summary: 'A downloadable dataset with a documented schema, a methodology note, and an in-browser preview.',
    sections: [
      {
        heading: 'Schema and guest safety',
        body: 'Every column is allow-listed in code and shown in the schema table below; nothing from the personal layer (confidence numbers, review notes, priors) ever ships in a public dataset.',
      },
      {
        heading: 'Key-gated datasets',
        body: 'Some datasets, like the retained article full text, need an access key. Unlock once at the Ask page and both the preview and the download open up for the rest of the session.',
      },
    ],
  },
};
