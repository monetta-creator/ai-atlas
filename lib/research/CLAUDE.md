# Research and Preprint

Research is a reading surface for one person: someone who builds AI products inside a financial services firm and does not read papers. Its front page is **Preprint**, a daily brief of about five arXiv papers, three bullets each, that publishes and emails itself. There is no review desk and no human gate anywhere in this path (the maintainer's decision, 2026-12-18: the old desk held 2,706 papers and nothing had reached the page since September). Never add one back. `docs/research-section.md` is the original July design, background only.

## Pages (`app/research`, components in `components/research`, styles `.pp-*` in `app/styles/preprint.css`)
- `/research` (public), the hub: one box (Enter searches, Ask sends the words to the home chat via `formAction="/"`), today's issue as a reading pane (`ReadingPane`, under the email's dot picture), "What the research is arguing about" (`OpenQuestions`), the field by topic (`FieldChart`, 28 days, scores of 75 and up), then "Also worth a look" and past issues. `?q=` searches the library. Admins also see Saved. Its styles are `.rh-*`.
- `/research/brief/[day]`: one past issue. `/research/topics/[slug]`: "What we know now", then the papers.
- `/research/[id]`: plainest first: the three bullets or one plain line, the detail (`papers.extraction`), terms, abstract, and last, folded, the Argument Map links. Papers never write evidence.
- `/research/settings` (admin): what to look for (steering), on/off, Run Now, recent runs, pending migrations. Recipients are on `/newsletters/people`.
- `/research/threads/[slug]` stays for Ask citations and old links; nothing links to it from the hub.
- Save and Hide (`PaperMarks`, `setPaperMark`) are the only marks: `review_status` `tracked` = saved, `dismissed` with a null `review_basis` = hidden. The old desk's bulk dismissals carry a basis and hide nothing (`NOT_HIDDEN` in `lib/data/preprint.ts`).

## Engine (`engine.ts`; crons 10:00, 11:50, 13:40, 15:40 UTC weekdays)
Steps on `research_runs.step`: `pull` → `triage` (scoring; the enum name is old) → `brief` → `analyze` → `topics` → `complete`. The brief goes out before the findings so it lands early in the morning.
- **Pull window** (`window.ts`, pure). arXiv shows a paper only after its evening announcement, so Friday-afternoon-to-Monday submissions first appear on Tuesday's run. Monday and Tuesday reach back four days, other days two, and any weekday whose pull did not finish (`research_runs.pull_ok`) is covered by the next one, up to 21 days. The old one-day window never pulled a weekend paper and lost every outage day for good.
- The query is an exact `submittedDate` range, oldest first, 200 a page, so `totalResults` is the true end. 429 and 5xx wait 5, 15, 30 seconds. A pull that still fails waits for the next window until 13:00 UTC, then the day goes ahead without it.
- Categories: cs.AI, cs.LG, cs.CL, cs.CV (`ARXIV_CATEGORIES`).
- Budget: `RESEARCH_DAILY_BUDGET_USD` (default 1.00) over `RESEARCH_FEATURES` (`budget.ts`). A normal day costs about $0.10 to $0.15.

## Preprint (`preprint/`)
- `topics.ts`: the 14 topics. A slug is stored in three tables, so it is permanent; a label can change.
- `core.ts` (pure): scores and limits, `arrangePicks` (at most two per topic, one vision or document paper when a good one exists), `cleanItem`, `unsupportedNumbers`, `quoteInSource`, `ownLinks`. **The model proposes words; this file decides what is published.**
- `score.ts`: title and abstract only, 25 a call, cheap model (`research_prefs.triage_model`, else GLM). `KEEP_SCORE` 55 = listed, `PICK_SCORE` 70 = can make the brief. `savePaperScores` never demotes a paper already `kept`: other pages link to it, and rejects are pruned after 90 days.
- `write.ts`: full text → notes → item → check → fix only the flagged fields → shorten. `claude-haiku-5-5`, or `PREPRINT_MODEL`. Measured 2026-12-18: reading and being brief in one call gave clipped, jargon-heavy lines; two steps fixed it, and a stronger editor model added nothing. GLM credited one model's result to seven, so it scores but does not write.
- The checker over-reports. Its objections count only when its quote is really in the paper (`quoteInSource`), and a fix may touch only the flagged field, or a correct line gets padded.
- `run.ts`: picks are stored before writing, items as they finish, then one publish. A paper that cannot be fetched or fails its checks gives way to the next pick. `refreshTopicNotes` rewrites a note when it is a week old and has new findings.
- `questions.ts` + `questions-core.ts` (migration `0091`, `research_questions`): the open questions, refreshed every six days inside the `topics` step. Haiku proposes and shortlists; `claude-sonnet-5-5` (`PREPRINT_JUDGE_MODEL`) decides which side each paper supports, because Haiku filed papers about the failures of agent teams as support for agent teams. It must write `effect` before `side`. Code keeps a question only with five papers and two on each side (`isOpen`, checked again on read). A running question keeps its wording through `keep_id`. About $0.12 a refresh.
- `trendOf` compares a topic's share of strong papers (two weeks against the four before) with a z-test: arXiv's volume swings by half week to week, so raw counts invent trends. `fieldHeadline` is the chart's title and says "steady" when nothing moved.
- `mail.ts` (pure) and `email.ts`: the issue as an email through `lib/newsletters`. `deliverPreprint` is safe to call again, and every later window does, to retry failures.
- The example items in `prompts.ts` set the voice. They were checked by hand against their papers; keep them inside the limits (tested).
- CLI: `npx -y tsx scripts/preprint.mts try|pull|rescore|score|issue|topics|questions`. `try` writes without saving; run it on a few papers after any prompt change. `issue` never emails.

## Findings, Ask, dataset
- `analysis.ts`: the structured finding on a paper page. The day's Preprint papers first, then scores of 75 and up, 25 a day. Reads 60,000 characters; at the old 24,000 most findings said the text was cut off.
- Papers and threads are in the Ask corpus (migration `0031` FTS). Papers mint `P`-tags on the same counter as signal `S`-tags.
- `research-export` (key-gated) ships saved and noted papers with full text; `research-papers` (public) ships kept papers.
- `roundup.ts` is only the citation gate for the retired `roundup` report kind. The Friday roundup never published once: it skipped weeks with no reviewed papers.

## Tests
`node scripts/test-preprint.mjs` (window, picks, limits, facts, links, email, open questions, trends).
