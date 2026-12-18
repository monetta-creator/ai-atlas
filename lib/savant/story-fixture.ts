import type { SavedSavantIssue, SavantPack, SavantNarrative } from './types';
import type { SavantStory, IssueBrief, LegDiagnostic } from './story-types';

// FIXTURE (2026-12-06): a fully populated Savant 2 issue for building and
// visually testing the web story renderer (components/savant/story/*) at
// /savant/preview/fixture. Every company, person, figure and document below
// is INVENTED for layout testing; none of it describes a real organization.
// It uses every exhibit kind, graded sources of every type, briefs, moved
// and unmoved hypotheses, and a fallback in the diagnostics.

const story: SavantStory = {
  version: 2,
  kicker: 'Follow the money',
  title: 'The compute lease nobody books: how AI capacity moved off the balance sheet',
  dek:
    'Three fictional cloud builders financed most of this year\'s new AI capacity through leases held by special-purpose vehicles. The filings show who carries the risk, and it is not always who the headlines say.',
  question: 'Who ends up holding the risk on the AI data centers financed this year, and what would make it visible?',
  readMinutes: 14,
  judgments: [
    {
      text: 'Most new AI capacity at the three builders was financed through off-balance-sheet vehicles rather than direct capital spending.',
      likelihood: 'very likely',
      confidence: 'high',
      basis: 'All three annual reports describe lease commitments that exceed reported capital spending on data centers for the year [^d1] [^d2], and the vehicle filings name the builders as sole tenants [^d4].',
    },
    {
      text: 'Lenders to the vehicles, not the builders\' shareholders, carry most of the residual-value risk if GPU prices fall faster than the leases assume.',
      likelihood: 'likely',
      confidence: 'moderate',
      basis: 'The leases run eight to ten years while the vehicles\' own depreciation schedules assume five to six years of useful GPU life [^d4] [^d6]; the gap sits with the senior lenders [^d7].',
    },
    {
      text: 'Bank exposure to these vehicles is real but small relative to capital at the lenders we could trace.',
      likelihood: 'likely',
      confidence: 'low',
      basis: 'Only two of the lenders disclose the exposure line by line [^d8]; the rest report it inside broader commercial real estate or project finance categories [^d9].',
    },
    {
      text: 'A disclosure change, not a default, is the likeliest way the market learns the size of the exposure in the next year.',
      likelihood: 'roughly even chance',
      confidence: 'moderate',
      basis: 'The accounting standard setter has an open project on lease disclosures [^d10], and one regulator has asked banks about concentration in data-center lending [^d11].',
    },
  ],
  blocks: [
    { type: 'p', md: 'On page 143 of a 210-page annual report, below a table of operating lease maturities, Meridian Cloud lists a commitment it did not mention on its earnings call: **$41.2 billion** in future payments to entities it does not own [^d1]. The entities have names like Kestrel Compute Holdings IV. They own the buildings, the power contracts and, increasingly, the chips.' },
    { type: 'p', md: 'That single line is the center of this week\'s investigation. Across three of the largest fictional cloud builders, more new AI capacity was paid for this year through leases than through the capital spending figures that analysts track [^d1] [^d2] [^d3]. The money is real. The question is whose balance sheet it sits on when the assumptions behind it stop holding.' },
    { type: 'exhibit', id: 'x1' },
    { type: 'h', id: 'how-it-works', text: 'How the structure works' },
    { type: 'p', md: 'The mechanics are not exotic. A builder signs a long lease with a vehicle created for one campus. The vehicle borrows against the lease, buys the land, the shell and the accelerators, and pays the lenders from the rent [^d4]. The builder records a lease liability, but the debt itself, and the risk that the hardware is worth less than the loan, stays with the vehicle and its lenders [^d6].' },
    { type: 'exhibit', id: 'x2' },
    { type: 'p', md: 'The filings for one vehicle describe the arrangement in unusually plain language. The tenant is "solely responsible for operating costs," while lenders "have no recourse to the tenant beyond the scheduled rent" [^d4]. In other words, if the chips age faster than the schedule assumes, the rent keeps flowing until the lease ends and the lenders hold whatever the hardware is worth then.' },
    { type: 'exhibit', id: 'x3' },
    { type: 'quote', text: 'If the chips age faster than the schedule assumes, the rent keeps flowing until the lease ends and the lenders hold whatever the hardware is worth then.' },
    { type: 'h', id: 'the-numbers', text: 'What the numbers show' },
    { type: 'p', md: 'Capital spending on data centers rose at all three builders, but the lease commitments rose faster, and at Meridian they now exceed a full year of capital spending [^d1] [^d5]. The pattern is the same in the warehouse series we track for the three companies.' },
    { type: 'exhibit', id: 'x4' },
    { type: 'exhibit', id: 'x5' },
    { type: 'p', md: 'The useful-life assumption is where the structure is most sensitive. The vehicles depreciate accelerators over five to six years [^d6]; the leases that pay for them run eight to ten [^d4]. A widely cited industry survey puts the economic life of a frontier training accelerator at three to four years before it moves to cheaper inference work [^d12].' },
    { type: 'callout', tone: 'finding', title: 'Finding', md: 'In every vehicle we could read, the lease term is longer than the depreciation schedule of the hardware it finances, by two to five years [^d4] [^d6].' },
    { type: 'h', id: 'who-holds-it', text: 'Who holds the risk' },
    { type: 'p', md: 'The lenders are a mix of private credit funds, insurers and a handful of banks [^d7]. Two banks break the exposure out [^d8]; the others fold it into project finance [^d9]. That makes the bank share hard to size, and it is the part of this story a supervisor would care about most.' },
    { type: 'exhibit', id: 'x6' },
    { type: 'exhibit', id: 'x7' },
    { type: 'p', md: 'We weighed three explanations for why builders prefer the structure: cheaper funding, keeping debt off the balance sheet, and speed. The evidence fits speed and funding cost better than concealment; the builders disclose the commitments, just not where most readers look [^d1] [^d13].' },
    { type: 'exhibit', id: 'x8' },
    { type: 'h', id: 'what-changes', text: 'What could change it' },
    { type: 'p', md: 'The likeliest catalyst is a disclosure rule, not a default. The accounting standard setter\'s open project would require vehicle-level detail for large commitments [^d10], and one supervisor has already asked banks how much of their book sits in data-center lending [^d11].' },
    { type: 'exhibit', id: 'x9' },
    { type: 'exhibit', id: 'x10' },
    { type: 'callout', tone: 'method', title: 'What we could not check', md: 'Vehicle-level loan terms are private for most campuses. We read the four vehicles whose filings are public and treat the rest as unknown, not as similar [^d4].' },
    { type: 'exhibit', id: 'x11' },
  ],
  exhibits: [
    {
      kind: 'keynumbers', id: 'x1', title: 'The commitments are larger than the spending that gets the attention',
      caption: 'Future lease payments disclosed in the three annual reports, against the year\'s data-center capital spending.',
      sources: ['d1', 'd2', 'd3'],
      items: [
        { value: '$41.2B', label: 'Meridian Cloud future lease payments', source: 'd1' },
        { value: '$27.8B', label: 'Corvid Systems future lease payments', source: 'd2' },
        { value: '$19.5B', label: 'Halcyon Compute future lease payments', source: 'd3' },
        { value: '1.3x', label: 'Meridian commitments over its capital spending', source: 'd5' },
      ],
    },
    {
      kind: 'flow', id: 'x2', title: 'One campus, four contracts', caption: 'How a single build is financed through a vehicle.', sources: ['d4', 'd6'],
      steps: [
        { title: 'Lease', detail: 'The builder signs an eight to ten year lease with a new vehicle.', source: 'd4' },
        { title: 'Borrow', detail: 'The vehicle borrows against the lease from senior lenders.', source: 'd7' },
        { title: 'Build and buy', detail: 'It buys land, shell, power and accelerators.', source: 'd4' },
        { title: 'Rent pays debt', detail: 'Scheduled rent services the loan; lenders have no recourse to the tenant.', source: 'd4' },
      ],
    },
    {
      kind: 'excerpt', id: 'x3', title: 'The clause that moves the risk', caption: 'From the offering memorandum of one vehicle.', sources: ['d4'],
      source: 'd4',
      text: 'The Tenant shall be solely responsible for operating costs of the Facility. The Lenders shall have no recourse to the Tenant beyond the scheduled rent, and the residual value of the Equipment at the end of the Term shall be for the account of the Borrower.',
      highlights: ['no recourse to the Tenant beyond the scheduled rent', 'residual value of the Equipment'],
      note: 'The "Borrower" is the vehicle; its lenders own the outcome if the equipment is worth less than the loan.',
    },
    {
      kind: 'series', id: 'x4', title: 'Lease commitments rose faster than capital spending', caption: 'Future lease commitments by quarter, three builders.', sources: ['d1', 'd2', 'd3'],
      query: { metric: 'lease_commitments', entities: ['Meridian Cloud', 'Corvid Systems', 'Halcyon Compute'], from: '2025-03-31', to: '2026-09-30' },
      resolved: {
        unit: '$B', source: 'd5',
        series: [
          { name: 'Meridian Cloud', points: [{ x: '2025-Q1', y: 18.4 }, { x: '2025-Q2', y: 21.0 }, { x: '2025-Q3', y: 24.7 }, { x: '2025-Q4', y: 29.9 }, { x: '2026-Q1', y: 33.2 }, { x: '2026-Q2', y: 37.5 }, { x: '2026-Q3', y: 41.2 }] },
          { name: 'Corvid Systems', points: [{ x: '2025-Q1', y: 12.1 }, { x: '2025-Q2', y: 13.3 }, { x: '2025-Q3', y: 15.8 }, { x: '2025-Q4', y: 18.6 }, { x: '2026-Q1', y: 21.9 }, { x: '2026-Q2', y: 24.4 }, { x: '2026-Q3', y: 27.8 }] },
          { name: 'Halcyon Compute', points: [{ x: '2025-Q1', y: 9.0 }, { x: '2025-Q2', y: 10.2 }, { x: '2025-Q3', y: 11.1 }, { x: '2025-Q4', y: 13.4 }, { x: '2026-Q1', y: 15.0 }, { x: '2026-Q2', y: 17.3 }, { x: '2026-Q3', y: 19.5 }] },
        ],
      },
    },
    {
      kind: 'bars', id: 'x5', title: 'Every lease outlasts the hardware schedule', caption: 'Lease term minus depreciation life of the accelerators, in years, for the four vehicles with public filings.', sources: ['d4', 'd6'],
      measure: 'Lease term minus depreciation life', unit: 'years',
      items: [
        { label: 'Kestrel Compute Holdings IV', value: 5, source: 'd4', highlight: true },
        { label: 'Kestrel Compute Holdings II', value: 4, source: 'd4' },
        { label: 'Bramble Data Trust', value: 3, source: 'd6' },
        { label: 'Larkspur Facilities', value: 2, source: 'd6' },
      ],
    },
    {
      kind: 'network', id: 'x6', title: 'The lenders behind the vehicles', caption: 'Who lends to which vehicle, from the vehicles\' filings and two bank disclosures.', sources: ['d4', 'd7', 'd8'],
      nodes: [
        { id: 'meridian', label: 'Meridian Cloud', group: 'company' },
        { id: 'corvid', label: 'Corvid Systems', group: 'company' },
        { id: 'kestrel4', label: 'Kestrel IV', group: 'product' },
        { id: 'kestrel2', label: 'Kestrel II', group: 'product' },
        { id: 'bramble', label: 'Bramble Trust', group: 'product' },
        { id: 'northbeam', label: 'Northbeam Credit', group: 'investor' },
        { id: 'harbor', label: 'Harbor Life', group: 'investor' },
        { id: 'firstriver', label: 'First River Bank', group: 'company' },
        { id: 'ofr', label: 'Supervisor', group: 'regulator' },
      ],
      edges: [
        { from: 'meridian', to: 'kestrel4', label: 'tenant', source: 'd4' },
        { from: 'meridian', to: 'kestrel2', label: 'tenant', source: 'd4' },
        { from: 'corvid', to: 'bramble', label: 'tenant', source: 'd6' },
        { from: 'northbeam', to: 'kestrel4', label: 'senior loan', source: 'd7' },
        { from: 'harbor', to: 'kestrel2', label: 'senior notes', source: 'd7' },
        { from: 'firstriver', to: 'bramble', label: 'term loan', source: 'd8' },
        { from: 'ofr', to: 'firstriver', label: 'concentration inquiry', source: 'd11' },
      ],
    },
    {
      kind: 'table', id: 'x7', title: 'What the two disclosing banks report', caption: 'Data-center lending as disclosed, latest quarter.', sources: ['d8', 'd9'],
      columns: ['Lender', 'Exposure', 'Share of loans', 'Disclosed as'],
      rows: [
        { cells: ['First River Bank', '$3.1B', '1.4%', 'Data-center lending'], source: 'd8' },
        { cells: ['Granite Mutual', '$1.8B', '0.9%', 'Data-center lending'], source: 'd8' },
        { cells: ['Other lenders', 'Not broken out', 'Unknown', 'Project finance'], source: 'd9' },
      ],
    },
    {
      kind: 'ach', id: 'x8', title: 'Speed and funding cost explain the structure better than concealment', caption: 'Three explanations for the off-balance-sheet structure, weighed against the same evidence.', sources: ['d1', 'd7', 'd13'],
      hypotheses: [
        { id: 'h1', label: 'Cheaper funding' },
        { id: 'h2', label: 'Hide the debt' },
        { id: 'h3', label: 'Build faster' },
      ],
      evidence: [
        { id: 'e1', text: 'Commitments are disclosed in the annual report notes', source: 'd1' },
        { id: 'e2', text: 'Vehicle debt prices below the builders\' own bonds', source: 'd7' },
        { id: 'e3', text: 'Campuses financed this way opened months sooner', source: 'd13' },
        { id: 'e4', text: 'Earnings calls do not mention the commitments', source: 'd14' },
      ],
      cells: [
        { h: 'h1', e: 'e1', fit: 1 }, { h: 'h2', e: 'e1', fit: -2 }, { h: 'h3', e: 'e1', fit: 0 },
        { h: 'h1', e: 'e2', fit: 2 }, { h: 'h2', e: 'e2', fit: 0 }, { h: 'h3', e: 'e2', fit: 0 },
        { h: 'h1', e: 'e3', fit: 0 }, { h: 'h2', e: 'e3', fit: 0 }, { h: 'h3', e: 'e3', fit: 2 },
        { h: 'h1', e: 'e4', fit: 0 }, { h: 'h2', e: 'e4', fit: 1 }, { h: 'h3', e: 'e4', fit: 0 },
      ],
      reading: 'Concealment has the most evidence against it: the commitments are disclosed, only in a place few readers look. Funding cost and speed both survive.',
    },
    {
      kind: 'timeline', id: 'x9', title: 'The road to a disclosure rule', caption: 'The steps that would make vehicle-level exposure visible.', sources: ['d10', 'd11'],
      events: [
        { date: '2025-11-04', title: 'Standard setter opens a lease project', detail: 'The project scope includes vehicle-level detail for large commitments.', source: 'd10' },
        { date: '2026-03-18', title: 'Comment period closes', detail: 'Sixty-two comment letters, most from preparers asking for a longer runway.', source: 'd10' },
        { date: '2026-06-09', title: 'Supervisor asks about concentration', detail: 'Banks were asked to report data-center lending as its own line.', source: 'd11' },
        { date: '2026-10-22', title: 'Staff recommendation published', detail: 'Staff recommend disclosure above a size threshold.', source: 'd10' },
        { date: '2027-02-01', title: 'Expected board vote', detail: 'Scheduled; could slip.', source: 'd10' },
      ],
    },
    {
      kind: 'quadrant', id: 'x10', title: 'Where the risk sits, by who can see it', caption: 'Savant\'s assessment of each holder\'s exposure against how visible it is today.', sources: ['d7', 'd8', 'd9'],
      x: { low: 'Hidden', high: 'Disclosed' },
      y: { low: 'Small exposure', high: 'Large exposure' },
      points: [
        { label: 'Private credit funds', x: 0.18, y: 0.82, note: 'The largest lenders by our count; least disclosure.', source: 'd7' },
        { label: 'Insurers', x: 0.35, y: 0.55, note: 'Senior notes, reported in aggregate.', source: 'd7' },
        { label: 'Disclosing banks', x: 0.84, y: 0.28, note: 'Small and visible.', source: 'd8' },
        { label: 'Other banks', x: 0.22, y: 0.32, note: 'Folded into project finance.', source: 'd9' },
        { label: 'Builders\' shareholders', x: 0.7, y: 0.45, note: 'Lease liabilities are on the balance sheet.', source: 'd1' },
      ],
    },
    { kind: 'evidence', id: 'x11', title: 'The evidence behind this issue', caption: 'Every source, grouped by how much weight it can bear.', sources: [] },
  ],
  counter:
    'The strongest case against our reading: leases are a normal way to finance real estate, and a ten-year lease on a building is not unusual even when the equipment inside ages faster. The builders may simply refresh the hardware inside the same lease, which would move the residual risk back onto them [^d13]. Two of the four vehicles allow equipment substitution [^d4].',
  changeView: [
    'A vehicle filing that ties rent to equipment refreshes paid by the tenant.',
    'Bank disclosures showing data-center lending above three percent of loans at more than two lenders.',
    'A secondary-market price for two-year-old accelerators above the vehicles\' book values.',
  ],
  method:
    'We read the three annual reports, the four vehicle filings that are public, two bank disclosures, the standard setter\'s project page and staff paper, and one supervisory letter. Figures come from those documents and from the Halftone metrics warehouse. We graded each source; the grades are listed below. Vehicle-level terms for the other campuses are private and treated as unknown.\n\n- 24 searches, 9 documents read in full\n- 3 explanations weighed against 4 pieces of evidence',
  sources: [
    { id: 'd1', title: 'Meridian Cloud annual report, note 14: leases', publisher: 'Meridian Cloud', url: 'https://example.com/meridian-annual-report', type: 'primary', grade: 'A', date: '2026-02-12', quote: 'Future minimum payments under leases not yet commenced total $41.2 billion.' },
    { id: 'd2', title: 'Corvid Systems annual report, commitments', publisher: 'Corvid Systems', url: 'https://example.com/corvid-annual-report', type: 'primary', grade: 'A', date: '2026-02-20', quote: 'Lease commitments for data-center capacity were $27.8 billion.' },
    { id: 'd3', title: 'Halcyon Compute annual report', publisher: 'Halcyon Compute', url: 'https://example.com/halcyon-annual-report', type: 'primary', grade: 'A', date: '2026-03-02', quote: null },
    { id: 'd4', title: 'Kestrel Compute Holdings IV offering memorandum', publisher: 'Kestrel Compute Holdings IV', url: 'https://example.com/kestrel-iv-memorandum', type: 'primary', grade: 'A', date: '2026-05-14', quote: 'The Lenders shall have no recourse to the Tenant beyond the scheduled rent.' },
    { id: 'd5', title: 'Lease commitments by quarter', publisher: 'Halftone metrics warehouse', url: '/datasets/intel-metrics', type: 'data', grade: 'A', date: '2026-10-30', quote: null },
    { id: 'd6', title: 'Vehicle depreciation policies, two trusts', publisher: 'Bramble Data Trust', url: 'https://example.com/bramble-policies', type: 'primary', grade: 'A', date: '2026-04-30', quote: 'Equipment is depreciated over five to six years.' },
    { id: 'd7', title: 'Private credit floods into AI data centers', publisher: 'Example Financial News', url: 'https://example.com/private-credit-ai', type: 'reporting', grade: 'B', date: '2026-08-03', quote: 'Lenders include private credit funds, insurers and a small number of banks.' },
    { id: 'd8', title: 'First River Bank quarterly supplement', publisher: 'First River Bank', url: 'https://example.com/first-river-supplement', type: 'company', grade: 'B', date: '2026-10-15', quote: 'Data-center lending: $3.1 billion.' },
    { id: 'd9', title: 'How banks report project finance', publisher: 'Example Banking Review', url: 'https://example.com/bank-project-finance', type: 'reporting', grade: 'C', date: '2026-07-21', quote: null },
    { id: 'd10', title: 'Leases: project page and staff paper', publisher: 'Accounting standard setter', url: 'https://example.com/lease-project', type: 'primary', grade: 'A', date: '2026-10-22', quote: 'Staff recommend vehicle-level disclosure above a size threshold.' },
    { id: 'd11', title: 'Letter to banks on lending concentration', publisher: 'A banking supervisor', url: 'https://example.com/supervisor-letter', type: 'primary', grade: 'A', date: '2026-06-09', quote: null },
    { id: 'd12', title: 'Survey of accelerator useful life', publisher: 'Example Research Group', url: 'https://example.com/accelerator-life', type: 'research', grade: 'B', date: '2026-05-01', quote: 'Three to four years before migration to inference.' },
    { id: 'd13', title: 'Builders explain the shift to leasing', publisher: 'Example Tech Daily', url: 'https://example.com/builders-leasing', type: 'reporting', grade: 'C', date: '2026-09-11', quote: null },
    { id: 'd14', title: 'Forum post on earnings call omissions', publisher: 'An anonymous forum', url: 'https://example.com/forum-post', type: 'reporting', grade: 'D', date: '2026-11-02', quote: null },
  ],
};

const briefs: IssueBrief[] = [
  { kind: 'map', title: 'The build-out question moved most', md: 'Evidence this week leaned toward delivery delays from power, not chips; the [physical build-out position](/claim/2.3) picked up four supporting items.' },
  { kind: 'regulation', title: 'Two supervisors on model risk', md: 'Two supervisors published model-risk expectations for generative AI in customer service, both asking for human review of adverse outcomes.' },
  { kind: 'research', title: 'Agents still fail at long tasks', md: 'A new benchmark finds the best agents complete about half of long, multi-step office tasks; most complete under a fifth.' },
  { kind: 'tools', title: 'Three new evaluation tools', md: 'Three tools for testing agent reliability launched; two are open source.' },
  { kind: 'other', title: 'Inference prices fell again', md: 'List prices for mid-tier models fell by roughly a third across three providers this quarter.' },
];

const diagnostics: LegDiagnostic[] = [
  { leg: 'plan', status: 'ok', model: 'claude-opus-5-5', ms: 21_400 },
  { leg: 'research', status: 'ok', model: 'claude-haiku-5-5', ms: 182_000 },
  { leg: 'write', status: 'ok', model: 'claude-opus-5-5', ms: 96_000 },
  { leg: 'editor', status: 'ok', model: 'claude-sonnet-5-5', ms: 31_000 },
  { leg: 'briefs', status: 'fallback', model: 'claude-haiku-5-5', ms: 4_100, note: 'timed out once; the second attempt wrote four of five briefs' },
];

const narrative: SavantNarrative = {
  title: story.title,
  summary: [],
  lead: { title: story.title, html: '<p>Fixture.</p>', wordCount: 3100 },
  hypotheses: {
    fresh: { statement: 'Within ten weeks, the accounting standard setter will publish a draft requiring vehicle-level disclosure of large compute leases.', html: '<p>Posed this week.</p>' },
    readings: [
      { id: 'h-fx-1', statement: 'Within eight weeks, a second large lender will begin breaking out data-center lending as its own line.', posedWeek: '2026-11-27', direction: 'strengthened', note: 'A supervisor\'s letter asked banks to report the line separately, which makes a second disclosure more likely before the horizon.', html: '', verdict: null, horizon: '2027-02-05', moved: true },
      { id: 'h-fx-2', statement: 'List prices for mid-tier models will fall by at least a quarter within eight weeks.', posedWeek: '2026-11-20', direction: 'weakened', note: 'Two providers held prices flat this week after the cuts in October.', html: '', verdict: null, horizon: '2027-01-15', moved: true },
      { id: 'h-fx-3', statement: 'A frontier lab will publish a reliability benchmark with third-party audit within eight weeks.', posedWeek: '2026-11-13', direction: 'closed', note: 'Closed: one lab published an audited benchmark on the 9th.', html: '', verdict: 'Confirmed by a published, audited benchmark.', horizon: '2027-01-08', moved: true },
      { id: 'h-fx-4', statement: 'Power interconnection delays will push at least two announced campuses past their stated opening dates.', posedWeek: '2026-11-06', direction: 'unchanged', note: 'No new filings this week.', html: '', verdict: null, horizon: '2027-01-01', moved: false },
      { id: 'h-fx-6', statement: 'A second builder will move a campus back onto its own balance sheet within ten weeks.', posedWeek: '2026-10-23', direction: 'retired', note: 'Retired: it duplicated a broader hypothesis already on the ledger.', html: '', verdict: null, horizon: '2027-01-01', moved: false },
      { id: 'h-fx-5', statement: 'Open-weight models will match the best closed model on a finance agent benchmark within twelve weeks.', posedWeek: '2026-10-30', direction: 'unchanged', note: 'No new results.', html: '', verdict: null, horizon: '2027-01-22', moved: false },
    ],
  },
  departments: [],
  editor: {
    name: 'the Desk Editor', verdict: 'publish_with_edits', requiredEdits: [], cuts: [],
    note: 'The investigation reads the documents rather than the coverage, and the counter-case is fair. I cut one sentence that read as an accusation against a lender we could not reach, and asked for the useful-life figure to carry its source.',
    checks: [],
  },
  research: { queries: [], roundsUsed: 14, webSearches: 24, dropped: [] },
  citedTags: [],
  dropped: [],
  models: { writer: 'claude-opus-5-5', editor: 'claude-sonnet-5-5', lead: 'claude-haiku-5-5' },
  revised: true,
  version: 2,
  story,
  briefs,
  diagnostics,
};

// The pack carries only what the Savant 2 view reads (issue number and the
// window); the rest of the legacy pack is irrelevant to the fixture.
const pack = {
  weekEnd: '2026-12-11',
  windowFrom: '2026-12-05',
  windowTo: '2026-12-11',
  issueNumber: 12,
  self: null,
  plan: null,
  hypotheses: { fresh: null, open: [] },
  notebook: { notes: [], connections: [], echoes: [], anomalies: [], misses: [] },
  moved: { evidenceByDirection: { supports: 0, contradicts: 0, neutral: 0 }, evidenceByLens: {}, signalsByLens: {}, topClaims: [], signals: [] },
  peers: { self: null, tiers: [], codes: [] },
  regulation: [],
  research: [],
  researchKept: 0,
  tools: { entrants: [], releases: [], reads: [] },
  ahead: [],
  numbers: { itemsRead: 0, outlets: 0, signals: 0, papers: 0, evidence: 0, connections: 0, anomalies: 0, companies: 0 },
  sources: [],
  mapHrefs: [{ href: '/claim/2.3', code: '2.3', statement: 'Physical build-out, not chips, sets the pace of AI capacity.' }],
  generatedAt: '2026-12-11T20:30:00.000Z',
} as unknown as SavantPack;

export const SAVANT_STORY_FIXTURE: SavedSavantIssue = {
  id: 'fixture',
  week_end: '2026-12-11',
  pack,
  narrative,
  is_published: false,
  generated_at: '2026-12-11T20:30:00.000Z',
};
