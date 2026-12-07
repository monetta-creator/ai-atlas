import type { PageInfoContent } from './page-info';

// Page explainer slice C (see lib/page-info.ts for the contract and voice):
// the daily edition (/blotter, /blotter/[day], /blotter/archive, /blotter/desk).
export const PAGE_INFO_C: Record<string, PageInfoContent> = {
  '/blotter': {
    title: 'How the daily edition works',
    summary:
      'The AI Atlas written up as a paper: the day\'s most significant developments, a column that ' +
      'connects them to the claims on the Argument Map, and everything else worth a line. It writes ' +
      'itself on weekday afternoons from what the engines already tracked.',
    sections: [
      {
        heading: 'Where the items come from',
        body: 'Every item on the page already exists as a record: the External Scan and Intel Desk sweeps, the discovery pipeline\'s approved candidates and published signals, research papers kept that day, and new tools on Mondays. Nothing is written from scratch for the edition; it clusters and ranks what the day\'s engines already stored.',
      },
      {
        heading: 'The front and the column',
        body: 'A cheap model drafts the five to seven front items and a short column in the style of a market letter, connecting two or three of the day\'s stories to the claims they touch. Every link it writes is checked against the day\'s own records before the page renders: a link the model invents, rather than one that resolves to a stored item, never appears.',
      },
      {
        heading: 'Coverage, not just headlines',
        body: 'Each story\'s coverage line counts how many distinct outlets reported it and what tier they are, the way a fact-checking service would. Blind spots lists developments the desk flagged as significant but never got picked up on, so the gaps are visible instead of hidden.',
      },
      {
        heading: 'Publishing',
        body: 'The edition auto-publishes: once it runs, its day is public at /blotter/<day> with no login needed, so it can be shared. The map-health dashboard that used to live at this address moved to the admin-only Desk.',
      },
    ],
  },
  '/blotter/[day]': {
    title: 'Reading an archived edition',
    summary: 'One day\'s edition, exactly as it ran. Use the arrows to step to the day before or after.',
    sections: [
      {
        heading: 'A frozen record',
        body: 'An archived edition never changes after it runs: the items, the column, and every link on the page are fixed to what the engines had stored that day.',
      },
      {
        heading: 'Reading the research marks',
        body: 'Each paper carries up to three dots: a human confirmed it, it bears on a standing position or thread, and the model-rated rigor is high. The line under the title is the paper\'s own finding in one sentence; the small caps line spells the marks out, and CONTRADICTS flags a paper that pushes back on a position.',
      },
      {
        heading: 'What builders are reading',
        body: 'Hacker News front-page stories a model judged useful for people building with AI inside a large regulated company, each with a one-line why and a tag, beside the vendor releases the tooling monitor caught in the window.',
      },
      {
        heading: 'Two downloads',
        body: 'Newspaper PDF is the edition as a two or three page paper, US Letter, every link live. Deck is the same edition as 16:9 slides.',
      },
    ],
  },
  '/blotter/archive': {
    title: 'The edition archive',
    summary: 'Every past edition, grouped by month, newest first.',
    sections: [
      {
        heading: 'What is listed',
        body: 'Guests see every published edition. Admins also see days that ran but were never published, useful for checking a run before it goes out.',
      },
    ],
  },
  // '/blotter/desk' retired 2026-09-26: the map-health/pipeline dashboard is
  // gone and the route now redirects to '/savant/desk', which renders no
  // PageTop of its own (it never reaches a page body), so no entry is needed.
  '/portals': {
    title: 'The portals',
    summary:
      'Every public surface of the Atlas in one place: what each portal is for and the pages inside it. ' +
      'The left rail lists the same portals under one entry; a portal\'s own pages appear as tabs at the top of that portal.',
    sections: [
      {
        heading: 'How to read this page',
        body: 'Each card is one portal: its name, a sentence on what it does, and its pages. Pages marked for access-key holders or the admin show only when you can open them.',
      },
    ],
  },
  '/savant': {
    title: 'How Savant works',
    summary:
      'Savant is the Atlas\'s autonomous weekly investigation: one issue every Friday, written for people ' +
      'leading AI adoption inside large regulated financial institutions and the executives they report to. ' +
      'It is its own imprint under The AI Atlas, and it needs an access key.',
    sections: [
      {
        heading: 'Public sources, graded',
        body: 'Savant reads what the Atlas\'s engines collect from public sources and searches and reads the public web for the week\'s investigation: filings, regulator documents, official data, company statements and reporting. Every source is graded, from A (a primary document or official data) to D (unverified), and every figure and link in an issue traces to a source the research actually read. It never reads admin notes or free text.',
      },
      {
        heading: 'Who can read it',
        body: 'An access key. The public page shows an issue\'s title and table of contents only, because an issue can name the companies the Atlas\'s intelligence registry tracks.',
      },
      {
        heading: 'The editorial rules',
        body: 'One investigation a week, tested against competing explanations, with judgments stated as a likelihood and a confidence and the strongest case against them. A second model acting as standards editor checks every cited sentence against its source before it publishes; an allegation of wrongdoing appears only when a court, regulator or filing makes it. One new falsifiable hypothesis a week, revisited until it is closed or retired at its horizon.',
      },
    ],
  },
  '/savant/[week]': {
    title: 'Reading an issue',
    summary: 'One week\'s issue, exactly as it published. Use the archive to browse every past week.',
    sections: [
      {
        heading: 'A frozen record',
        body: 'An issue never changes after it publishes: the sources it read, the hypotheses it moved, and every link on the page are fixed to that week.',
      },
      {
        heading: 'Reading the judgments and sources',
        body: 'Each judgment carries a likelihood (from almost no chance to almost certain) and a confidence that reflects the quality of the evidence. A footnote number opens its source: the grade, the type, and the passage the research used.',
      },
      {
        heading: 'Reading the hypotheses',
        body: 'Each week poses one new hypothesis and reads the standing ones: strengthened, weakened or unchanged, and by its horizon closed with a verdict or retired when the public record cannot settle it.',
      },
    ],
  },
  '/savant/archive': {
    title: 'The Savant archive',
    summary: 'Every past issue, newest first.',
    sections: [
      {
        heading: 'What is listed',
        body: 'Access-key holders and the admin see every issue with its title and issue number. Anyone else sees the same list\'s table of contents only, with a link to request a key.',
      },
    ],
  },
  '/savant/record': {
    title: 'The company record',
    summary:
      'Everything public about the reader organization since ChatGPT: filings, press releases, news, research, ' +
      'patents and the regulatory record, with the AI timeline and the cited profile Savant reads.',
    sections: [
      {
        heading: 'Where it comes from',
        body: 'A one-time backfill of public sources, keyed to each document\'s own publish date, never the maintainer\'s notes or anything not already public.',
      },
      {
        heading: 'Who can read it',
        body: 'An access key or the admin password, the same gate as the rest of Savant.',
      },
    ],
  },
  '/savant/desk': {
    title: 'Savant control panel',
    summary:
      'Steer Savant without gating it: choose the model for each task and see the projected cost per issue, ' +
      'nudge what it looks at, how deep and how hard it researches and how the story reads, and follow its runs ' +
      'and its hypothesis ledger.',
    sections: [
      {
        heading: 'How the week runs',
        body: 'A weekday pass writes to the notebook at 17:15 UTC: Monday it chooses the week\'s investigation, and every day it adds notes, connections, anomalies and misses. Friday at 20:00 UTC the issue researches, writes, passes the standards editor and publishes, resuming in later windows if a run needs more time.',
      },
      {
        heading: 'Steering, not orders',
        body: 'The watchlist, your questions, the suggested next investigation, focus weights and the avoid list are inputs the plan weighs; Savant still chooses. The suggested investigation and a question it takes up are used once.',
      },
    ],
  },
  '/field-reports': {
    title: 'How Field Report works',
    summary:
      'Research reports the Atlas writes on request: it drafts a plan you edit, researches the Atlas records ' +
      'first, then the web for gaps, and labels every paragraph by where it came from.',
    sections: [
      {
        heading: 'Starting one',
        body: 'Field Report is a mode of the Ask workspace: ask a question, pick Brief (a few minutes, under a dollar) or Full (longer, an editor review and figures), edit the plan the Atlas proposes, then run it. The run happens in the background, so closing the tab does not lose it.',
      },
      {
        heading: 'Sourcing and labeling',
        body: 'Every paragraph is marked Atlas, Web, Mixed, or the Atlas\'s own analysis, both inline and in the provenance bar at the top of the report, so a reader always knows where a claim came from.',
      },
      {
        heading: 'Who can read one',
        body: 'A keyholder sees their own reports and any the admin has published; admin sees every run. A report is never visible to a guest, published or not.',
      },
    ],
  },
  '/field-reports/desk': {
    title: 'Field Report desk',
    summary:
      'The admin console for Field Report: the enabled switch, the model each size uses per role, effort, web ' +
      'searches, both daily caps, a live cost estimate, and recent runs.',
    sections: [
      {
        heading: 'Models',
        body: 'Research, writer and editor call the Anthropic Messages API directly for their tool loop and adaptive thinking, so those three pickers offer Anthropic models only. Figures goes through the routed structured call and can pick any catalog model.',
      },
      {
        heading: 'Money',
        body: 'A keyholder is capped per key per day; all keyholders together share a second, higher cap. Admin runs are uncapped. Both are read from today\'s ai_cost_log rows for Field Report\'s features.',
      },
    ],
  },
  '/field-reports/[id]': {
    title: 'Reading a Field Report',
    summary: 'A cited research report: the plan\'s sub-questions as the contents, a provenance chip on every paragraph, and two appendices covering how it was researched and what it cites.',
    sections: [
      {
        heading: 'Provenance',
        body: 'Atlas means the paragraph rests on a tracked record; Web means a public source the run found while filling a gap; Mixed draws on both; Analysis is the Atlas\'s own reasoning, never presented as sourced.',
      },
      {
        heading: 'Appendices',
        body: 'Appendix A lists every research round and query the run made. Appendix B lists every source the report actually cites, in reading order.',
      },
    ],
  },
  '/capabilities': {
    title: 'What the bar can do',
    summary: 'Every skill, agent, and tool behind Atlas, the chat, generated from the capability manifests so it never drifts from what the chat actually does.',
    sections: [
      {
        heading: 'Skills and agents',
        body: 'A skill is a short recipe for one answer, started with a slash command. An agent is a longer job started with an at-mention: it plans, runs in the background, and leaves an artifact. Each example opens the chat with the text filled in.',
      },
      {
        heading: 'Who sees what',
        body: 'Admins see every capability. Access-key holders see the set open to keys. The model-side tools are listed for reference; the bar picks them on its own.',
      },
    ],
  },
};
