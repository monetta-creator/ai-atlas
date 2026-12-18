# Savant (/savant/*)

Halftone's autonomous weekly investigation, Fridays, for people leading AI adoption in large regulated financial institutions. Its own imprint under Halftone (its own red and its name in the publications' lettering; strapline "An autonomous research agent with an editorial point of view. Produced by Halftone."). Migs `0068`-`0069`, `0089` (Savant 2).
Full write-up: docs/savant.md

## Savant 2 (2026-12-06; first issue 2026-12-11)
- One investigation a week, written like an intelligence analyst who writes long-form: judgments up front in ICD 203 likelihood words with a confidence, a sourced story, the case against, what would change the view. Quality bar: the best independent investigative research. Prompts describe qualities; they never name outlets.
- **No reader-organization framing.** The registry's `self` row is never a subject: the pack is built with `{ v2: true }` (no `self`, no peer tables), the self name joins the avoid list for the plan, research and writer, `scrubNames` removes any sentence that still names it, `readHypotheses` retires hypotheses framed around it, and charts exclude the `self` tier. The name comes from the DB at run time, never from code.
- Investigating named third parties is allowed under strict standards: an allegation of wrongdoing only when a court, regulator or filing (a grade A source) states it, attributed (`storyChecks` ALLEGATION check + the standards editor).
- Budget $15 a week by default (`savant_prefs.budget_usd`, the control panel). Cheap models for legwork, expensive for the high-leverage calls.

## Access & guest safety
- Key-gated (keyholder/portal + admin) because issues can name the private intel registry's tracked companies.
- `/savant` (latest): guests see title + `SAVANT_TOC` only (the intel deck's `identity.tier === 'admin' || identity.active` gate).
- Public data only. The ONE registry field allowed into a prompt is `intel_companies.public_blurb` (never `notes`, never `dossier`).
- `/reports` shows the issue card portal-only (`PORTAL_ONLY_KINDS`).
- `/savant/record` (the company record) stays reachable for keyholders but left the nav with Savant 2: lib/history/CLAUDE.md.
- `/savant/preview/<week>` (dev only, 404s in production, admin-gated) renders `private/savant/preview/<week>.json` from a dry run; `/savant/preview/fixture` renders `lib/savant/story-fixture.ts`.

## The control panel (`/savant/desk`, admin, `maxDuration = 800`)
- `lib/savant/control.ts` (client-safe, pure): `TASKS` (plan, research, write, editor, briefs, readings, note; each with its cost features and token profile), `DEFAULT_MODELS` (Opus plans and writes, Sonnet edits, Haiku does research, briefs, readings, notes), `MODEL_PRESETS`, `MODEL_CHOICES` (`anthropicOnly` tasks: research and write), `DEPTH` (scan/standard/deep/max: research passes, rounds, searches, fetches), `SavantSteer` (watchlist, reader questions, avoid list, focus weights, a one-shot target hint, depth, skepticism 0-3, horizon 4-12 weeks, length, visual appetite, tone, prefer primary, favor/block domains, audience note), `estimateIssue` over the live rate cards.
- Stored on `savant_prefs.models` / `.steer` / `.budget_usd` (mig 0089); `getSavantPrefs` resolves them (`resolveModels`, `resolveSteer`), so a partial or stale value always falls back to the default.
- Steering informs, never gates: the plan weighs the hint, the watchlist and the reader questions; the agent stays autonomous. The plan consumes the target hint and the reader question it took up (`consumeSteer`, jsonb edited in place).
- Files: `app/savant/desk/page.tsx`, `components/savant/control/*`, `lib/actions/savant-control.ts`, `lib/mutations/savant-control.ts`, `lib/data/savant-control.ts` (rates, per-task cost history, diagnostics, ledger), `app/styles/savant-control.css`.

## Phase 1: the notebook (weekdays)
- `lib/savant/notebook.ts` `runNotebookDay(day)`: weekdays 17:15 UTC via `/api/cron/savant`; `?day=` backfills. By hand: `scripts/savant-notebook.mts <day> [--skip-plan] [--skip-note] [--show]`.
- Idempotent rows in `savant_notebook`, unique on `(week_end, day, kind, key)`; week = the Friday via `weekEndFor`.
- Connections (`connections.ts`), anomalies (`anomalies.ts` + `anomalies-core.ts`, codes from `metric-codes.ts`; key on codes, select by latest PERIOD), misses (`misses.ts`): unchanged from v1.
- Monday plan (`plan.ts`, feature `savant_plan`, `models.plan`, effort medium): a TARGET (one company, product, deal, regulator action, market or claim), a checkable KEY QUESTION, two to four competing EXPLANATIONS, LEADS (documents, searches, series), the reader question it took up, and the week's new hypothesis with a horizon (`horizon_week`). `plan-core.ts` `validatePlanV2` (the v1 validator reads `topic`; v2 maps `target` into it) and the rotation fallback. `lead_override` is still honored once.
- Daily note (`note.ts`, `savant_note`, `models.note`).

## Phase 2: the Friday issue (`lib/savant/issue.ts`)
- `runSavantIssue(weekEnd, { deadlineMs, force, email, origin, onLeg, dry, replan })`. Crons Fridays 20:00 UTC `/api/cron/savant/issue`, resume sweeps 20:20, 20:40, 21:00, 21:20 (`/sweep` .. `/sweep4`), every route `maxDuration = 800`, calls run 740s. `?week=` backfills, `?force=1` rebuilds.
- Legs park in the notebook (kind `query`, key `leg:<name>`); a dry run parks to `private/savant/preview/<week>.legs.json` and writes `<week>.json`, saving nothing (no plan, hypothesis, issue, ledger or email). Local: `npx -y tsx scripts/savant-issue.mts <week> [--force] [--reset-legs] [--email] [--dry [--replan]]`.
- Legs:
  - plan if the week has none, or only a pre-v2 plan (no `target`).
  - pack (`buildSavantPack(week, { v2: true })`).
  - `research1..N` (`research.ts`, feature `savant_research`, `models.research`, Anthropic only): Halftone tools in keyholder scope (`search_atlas`, `fetch_record`, `search_articles`, `search_items`, `metrics`, `company`, `timeline`, `whats_new`) + `web_search_20260318` + `web_fetch_20260318` (blocked domains from the panel), then `submit_dossier`. Every web result, fetched page and url a tool printed is captured in the corpus; `dossier-core.ts` `ingestDossier` keeps only sources the corpus holds, grades them (A only on official hosts or data; Halftone records at most B), assigns `d1..` ids, merges passes. Later passes start from `dossierBrief` and the open leads; one extra pass runs when the planned ones end with fewer than three sources. Needs 240s left; capped at 330s.
  - Landmine (Nov 27 dry run): the model may call `submit_dossier` in any round, so every round's `max_tokens` has room for the whole file; a submission cut off at `max_tokens` or without sources is dropped with its turn and the final call asks again, more concisely.
  - `write` (`story.ts`, `savant_write`, `models.write`, streamed, `submit_story`): judgments, blocks, exhibits, counter, change view, method. `story-core.ts` `validateStory`: cites only to dossier ids, links only to dossier urls or claim/bridge hrefs, exhibit numbers must be in `dossierNumbers`, excerpts must be passages the research quoted, the visual appetite caps placed exhibits (`EXHIBIT_CAP`). Then `series.ts` `resolveSeries` fills line charts from `intel_metrics` (never the `self` tier) and adds each company's public series as a grade A source. Needs 450s left (a story with thinking takes minutes).
  - `editor` (`standards.ts` `standardsReview`, `savant_editor`, `models.editor`): `storyChecks` first, then a standards review against each cited source's quote and evidence lines; edits target `block:N`, `judgment:N:text|basis`, `counter`, `exhibit:ID`.
  - `revise` (`reviseStory`, `savant_revise`, `models.write`): replacement text as patches; `applyPatches` rejects a patch that adds a number. Then `scrubNames`.
  - `briefs` (`briefs.ts`, `savant_briefs`): three to six "Also this week" briefs; links gated to the pack's allow-list (`gateMdLinks`).
  - `readings` (`readings.ts`, `savant_readings`): every open hypothesis posed before this week; `moved` ones lead; at its horizon (`horizon_week`, or posed week + panel horizon for older ones) it must be closed with a verdict or retired.
  - save (kind `savant`, published), the ledger (`updateHypothesis` sets status open/closed/retired and fills a missing horizon), email.
- Stored: `narrative.version = 2`, `story`, `briefs`, `diagnostics` (one `LegDiagnostic` per leg; the web shows admins a strip when a leg fell back). `narrative.lead.html` is `storyMarkdown` flattened for the PDF and email; `summary` = the judgments; `departments` = one "Also this week" block.
- Failure is never silence: no budget, fewer than three sources or a write error publish `fallbackStory` (what the desk set out to do and what it found, sourced) and say why in the diagnostics.
- Legacy v1 modules (`lead.ts`, `write.ts`, `editor.ts`, `figures.ts`, `peers.ts`, `cost-model.ts`) stay for rendering and re-running issues before 2026-12-11; the v2 path imports only `md2html` from `write.ts` and `resolveTagHrefs` from `lead.ts`.

## Rendering
- Web: `components/savant/SavantView.tsx` renders v1 issues as before and v2 issues through `components/savant/story/*` (`StoryView`, `Hero`, `Judgments`, `Rail`, `SourceContext`/`Cite` footnote inspector, `exhibits/*`). Section anchors are `SAVANT_TOC` (`bottom-line`, `lead`, `case-against`, `briefs`, `hypotheses`, `method`, `sources`).
- PDF (`lib/pdf/savant-doc.tsx`): unchanged layout; `tocFor(narrative, 'pdf')` picks `SAVANT_PDF_TOC_V2` or `SAVANT_TOC_V1`.
- Email (`email.ts`): judgments as the bullets, `tocFor(narrative, 'web')`; gated by `savant_prefs.email_enabled` (default off).

## Model notes
- `lib/llm/claude-caps.ts`: Opus 5.5, Sonnet 5.5, Fable 5.1/5.2 reject forced `tool_choice` (400). `runStructured`, the research final call and the story call use `tool_choice: auto` + an instruction naming the tool + one nudge for those. Thinking is adaptive by default on the 5.x models and counts against `max_tokens` (`withThinkingHeadroom`).
- `routedStructured` takes `effort`; strict schemas need `additionalProperties: false` on every object. The story tool is non-strict on purpose (a strict multi-kind exhibit schema is too large a compiled grammar).

## Tests
- `npx -y tsx scripts/test-savant-story.mts` (dossier, story validator, checks, patches, scrub, control, plan v2, caps), `scripts/test-savant-core.mjs`, `scripts/test-savant-issue.mjs`, `scripts/test-savant-figures.mjs` (v1).
