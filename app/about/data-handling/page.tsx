import Prose from '@/components/Prose';
import Editable from '@/components/Editable';
import PageTop from '@/components/PageTop';
import { getEditContext } from '@/lib/content';
import { isAdmin } from '@/lib/auth';
import { portalGroups } from '@/lib/nav';
import { DATASETS } from '@/lib/datasets/registry';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Data handling · Halftone' };

// The surfaces and dataset counts are derived from their registries so this page
// cannot drift from the nav or the Data Portal. Both modules are pure (no DB).
const PORTAL_LABELS = portalGroups().map((g) => g.label);
const PORTAL_LIST = `${PORTAL_LABELS.slice(0, -1).join(', ')}, and ${PORTAL_LABELS[PORTAL_LABELS.length - 1]}`;
const DATASET_COUNT = DATASETS.length;
const KEY_GATED_COUNT = DATASETS.filter((d) => d.keyGated).length;

const SECTIONS = [
  {
    id: 'what-and-who',
    heading: 'What this is and who runs it',
    body: `Halftone is a personal project. It runs on the maintainer’s own hosting accounts (Vercel for the application, Supabase for the Postgres database) and is not an employer system, an official product, or the view of any organization the maintainer works for or with. The site is public by URL: anything not behind an access key or a sign-in can be read by anyone who has the address. The public surfaces are ${PORTAL_LIST}. The confidence levels on the argument map are the maintainer’s own judgments and nothing else.`,
  },
  {
    id: 'sources',
    heading: 'Where the data comes from',
    body: (
      <>
        <p>
          Every collection engine reads public sources only: the engines hold no subscriptions and never log in, so
          what is stored is what a page serves to an anonymous reader, whether fetched directly or through the Jina
          reader. A page that refuses to be fetched is kept as a title and a link (plus the search result’s snippet,
          where there is one) rather than as text.
        </p>
        <ul>
          <li>External Scan and the discovery pipeline: public RSS and Atom press feeds, Tavily news search, CourtListener for court dockets, and Anthropic’s web search tool as the fallback when Tavily is unavailable and for the pipeline’s post-run coverage check.</li>
          <li>Research: the arXiv API for papers.</li>
          <li>Intel Desk: company press feeds, Bing News RSS as the default news feed, Tavily search, SEC EDGAR filings and XBRL financials, FDIC call-report data, CFPB complaint statistics, Federal Reserve Y-9C holding-company reports (loaded quarterly from a downloaded public file), and the public Greenhouse and Lever job boards of tracked companies.</li>
          <li>Tooling Monitor: Tavily search, the Hacker News front page via Algolia, GitHub repository search, Product Hunt when an API token is configured, and Anthropic’s web search tool for category enumeration pulls and product deep dives.</li>
          <li>Startup Scout: Anthropic’s web search tool for company discovery and research sweeps.</li>
          <li>The Daily Edition: the Hacker News front page and a market strip from Yahoo Finance’s chart endpoint, an unofficial feed that can stop working without notice.</li>
          <li>The one-time history (September 2026): Tavily news search month by month back to November 2022, for the AI economy before the engines started. The public record of the organization Savant writes for and of a few chosen peers, kept for access-key holders, adds SEC EDGAR filings and their press-release exhibits, OpenAlex for research credited to it, the USPTO patent search when a key is configured, regulator websites (OCC, Federal Reserve, FDIC, CFPB, the Justice Department and the FTC), and regulations.gov and govinfo when a key is configured.</li>
          <li>Fetching: article pages are fetched directly; when a host blocks the fetch, Jina Reader (r.jina.ai) is tried as a fallback.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'processors',
    heading: 'Third-party processors',
    body: 'Text collected here is sent to outside services to be processed. Anthropic’s Claude models run the reasoning legs, from dossiers to Savant’s writer and editor; Savant’s research leg also uses Anthropic’s web search and web fetch tools, so Anthropic’s services run those searches and read those public pages. OpenRouter routes calls to open-weight models from several labs, run by whichever inference provider OpenRouter selects for the call. Tavily performs news search. Jina fetches pages the site cannot fetch itself. Resend sends the agent’s daily brief and access-request notices by email to the maintainer. Questions typed into the chat are also sent to an embedding model (text-embedding-3-small) through OpenRouter so the meaning search can run; see How Ask finds things. Vercel hosts the application and, through Vercel Web Analytics, counts page views: each view sends the page path, referrer, and coarse device and country data to Vercel, without cookies and without a per-visitor identifier that persists across days. Supabase hosts the database. On the Tooling Monitor your browser loads vendor logos directly from Google’s favicon service and from GitHub, so those two services see your request; nothing from that is stored here. Each of these providers applies its own retention and training terms to what is sent to it, and this site does not control those terms.',
  },
  {
    id: 'sent-to-models',
    heading: 'What is sent to model providers',
    body: 'Article text and filings, for summaries, tags, and fact extraction. Extracted facts, when a dossier or a report is composed from them. A question typed into the chat on the home page, the record excerpts retrieved for it, and the recent conversation: the question and the previous user turn go to the classifier (a Qwen model via OpenRouter) and to a short routing model (a small Llama model via OpenRouter) that chooses the answering model and whether the turn needs the web; the question, the excerpts, and up to the last twelve turns of the conversation (about 8,000 characters, your questions and the earlier answers) go to the answering model, Claude Haiku via Anthropic unless the admin picks another model for a conversation, which may be a larger Claude model or an open-weight model through OpenRouter; with an open-weight model, web search goes through Tavily instead of Anthropic. Members and access keys always get the low-cost Claude model. The Enhance button sends the typed or dictated question to Claude Haiku via Anthropic to tidy it and draft a plan before it is answered. The text of a document uploaded on a Scout profile or the add-source form. The free-text context field on the tooling report console, which is written into the report pack. When web search is switched on in the chat, or when a fresh question the records do not cover switches it on automatically for that turn, the question also goes to Anthropic’s search tool. Halftone also answers an AI assistant connected through its MCP endpoint with the admin token or an access key: the records a call returns go to that assistant, and to whichever model provider the person connecting it uses, under that provider’s terms. An access key sees only what it sees in the chat.',
  },
  {
    id: 'stored',
    heading: 'What is stored and for how long',
    body: 'The database keeps the full text of every collected article, filing, and paper; the text extracted in the browser from uploaded documents; the facts, tags, scores, and summaries the models produce; and the data packs behind every generated report, including the tooling report’s context field. Halftone’s own reports (the Daily Edition, Savant) are cut into passages and indexed for Ask the same two ways as the records, so an answer can cite a report passage beside the records under it. The one-time history since November 2022 is stored apart from the daily collections and keyed on each article’s own date, so none of it appears as today’s news; its drafts reach the map only when the maintainer publishes them. Ask conversations started by the maintainer or an access key (never a guest) are kept in the database under their owner, the maintainer or the access key by its id, so a thread follows its owner between devices; deleting one in Ask archives it rather than erasing it. Everything is kept indefinitely. There is no retention limit and no deletion job today. Archiving a signal or a draft hides it from the public surfaces; it does not delete the row. Every model run started from a button (a report, a diagnosis, an AI suggestion) leaves a small record: its steps, how long it took, what it cost, and who started it, the maintainer or an access key by its id, never a name; that record is what lets a run continue after its page is closed. Uploaded documents are never stored as files: the browser extracts the text, sends the text, and discards the file. The one exception is the feedback box, whose screenshots are stored in the database and are visible only to the maintainer. The Data Portal’s schema map (/datasets/schema) shows the shape of every table this stores, grouped by subsystem, with no row of data ever shown.',
  },
  {
    id: 'personal-data',
    heading: 'Personal data',
    body: (
      <>
        <p>
          The feedback box stores the email address you enter (it is required), the page you were on, your browser’s
          user-agent string, and any screenshots you attach. Only the maintainer can read a ticket. Source dossiers and
          Scout company profiles carry facts about named authors, founders, and team members drawn from public sources;
          a dossier notes the basis of each claim, and a Scout profile lists the pages it consulted. An access request
          stores the name, work email address, and reason you enter.
        </p>
        <p>
          Sign-in accounts exist only for people the maintainer adds by email; there is no self-registration. An account
          stores your name, email address, and role; your password only as a salted scrypt hash; your authenticator
          app&rsquo;s secret encrypted (AES-256-GCM); your unused recovery codes only as hashes; and each signed-in
          session as a hash of its cookie, with the browser&rsquo;s user-agent string and network address. Every sign-in
          attempt, success or failure, is logged with the email typed, the time, the network address, and the
          user-agent, for security review and to lock out password guessing; the log is visible only to the maintainer,
          and your own recent activity is listed on your account page. The robot check on the sign-in form runs in your
          browser and is checked on this server. Sign-in sends nothing to any outside service, and it sends no email.
        </p>
        <p>
          The newsletters go only to people the maintainer adds by email. For each person the database keeps the
          address, an optional name, which newsletters they get, and a delivery log: which issue went out, when, and
          whether it was accepted. Only the maintainer can read the list. Resend, an email delivery service, receives
          the address and the message in order to deliver it. The emails carry no tracking pixel. Every one has an
          unsubscribe link that works without signing in; after that the address stays on file only so it is not mailed
          again, and the maintainer can delete it, delivery log included, on request.
        </p>
        <p>
          Do not enter confidential information into the chat, a document upload, or any form on this site. Everything you
          type may be stored here and sent to the processors above.
        </p>
      </>
    ),
  },
  {
    id: 'access-tiers',
    heading: 'Access tiers',
    body: `Three tiers. A guest, with no session at all, sees the public layer: the surfaces above with confidences stripped, published signals only, and the ${DATASET_COUNT - KEY_GATED_COUNT} public datasets. An access key (per-person, issued by the maintainer on request through the request form, expiring after 90 days unless renewed; a legacy shared key remains during the migration) unlocks the chat on the home page, the ${KEY_GATED_COUNT} key-gated datasets (retained article text, machine-extracted records including items no human has reviewed, agent scores, rigor priors, and dossier fields), tooling reports and drafts, and the Scout research tools and document upload. A member account (a person the maintainer adds by email, who signs in with a password and a code from an authenticator app) gets the same access as an access key. The admin, an account with the admin role that signs in the same two-factor way, sees the personal layer (confidences, rationales, reliability priors), every draft, and the operating consoles.`,
  },
  {
    id: 'model-written',
    heading: 'Model-written and auto-published outputs',
    body: (
      <>
        <p>
          Most of what the models produce is a proposal a human then commits or discards. Nine things publish without
          a human step, and a tenth is handed to access-key holders unreviewed:
        </p>
        <ul>
          <li>The Daily Edition, written each weekday from what the engines already stored, by default by a GLM model via OpenRouter (the model is a setting).</li>
          <li>Preprint, the weekday research brief: a model scores new arXiv papers, a Claude Haiku model reads the chosen ones in full and writes each item, and a second pass checks it against the paper. The topic notes on the Research pages are written the same way. The open questions there are chosen by the same Haiku model, and a Claude Sonnet model decides which side each paper supports. The Frontier map is drawn from those scores and from how close each paper sits to earlier ones in meaning (embeddings), with no further model call. It goes out with the brief as a picture.</li>
          <li>The Monday tooling entrants report, written by Claude Sonnet.</li>
          <li>The weekday company intel deck, written from the Intel Desk’s collected items, extracted facts, filings, and metric moves; it goes out to access-key holders and the admin only, never guests, since it names the companies the desk tracks.</li>
          <li>Savant, a weekly research report written from the same public engine data, researched from public documents and the web, drafted and checked by two separate model personas (a writer and a standards editor); it also goes out to access-key holders and the admin only, since it can name the companies the intelligence registry tracks.</li>
          <li>High-significance pipeline signal drafts that touch at least one claim, published after a veto window (48 hours by default) unless a human archives them first.</li>
          <li>Tooling products scored at or above the catalog threshold, which enter the public catalog automatically.</li>
          <li>Period reports, which are public as soon as the admin saves one.</li>
          <li>The Briefcase&rsquo;s section briefs: each Monday a Claude model writes a short orientation paragraph for sections of the company context packs that have a public record behind them. The packs themselves are rendered by code from public records; the briefs sit under a label that says a model wrote them, keep only links to their own section&rsquo;s sources, and lose any sentence stating a figure the section does not. They go to access-key holders and the admin only.</li>
        </ul>
        <p>
          Field Reports are a separate case: research reports written on request. The person asking (the admin, or a
          holder of a personal access key) edits the research plan and starts the run; Claude models then research the
          Halftone records, search the web for gaps, and write the report, labeling every paragraph by whether it rests on
          Halftone records, web sources, both, or the model&rsquo;s own analysis. A report stays visible to the person who
          ran it and the admin until the admin publishes it to other access-key holders. Field Reports are never public
          and are never added to Ask&rsquo;s shared corpus. Each access key has a daily spending allowance for them.
        </p>
        <p>
          The Daily Edition, the tooling reports, the generated sheets, the thesis reports, Savant,
          Field Reports, the Briefcase&rsquo;s briefs, and the company intel deck pass a citation gate, so a link the records cannot vouch for is stripped. Period
          reports are edited by the admin before saving; a signal draft’s claim touches are checked against live claim
          codes but its text is not link-gated. A confidence on the argument map never moves without a human-written
          rationale.
        </p>
      </>
    ),
  },
];

export default async function DataHandlingPage() {
  const [admin, { editing, txt }] = await Promise.all([isAdmin(), getEditContext()]);
  return (
    <>
      <PageTop
        pathname="/about/data-handling"
        label="Data handling"
        viewer={{ admin, portal: admin }}
        title={
          <Editable
            as="h1"
            k="about.data-handling.title"
            value={txt('about.data-handling.title', 'Data handling')}
            editing={editing}
          />
        }
      />
      <Prose sections={SECTIONS} editing={editing} keyPrefix="about.data-handling" txt={txt} />
    </>
  );
}
