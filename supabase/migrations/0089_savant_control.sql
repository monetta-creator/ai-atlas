-- Savant 2 (2026-12-06): the control panel and the investigation engine.
--
-- savant_prefs gains the panel's state:
--   models     per-task model picks ({plan, research, write, editor, briefs,
--              readings, note}); missing keys fall back to lib/savant/control.ts
--              DEFAULT_MODELS, so an empty object is a valid "use defaults".
--   steer      the steering controls (watchlist, questions, avoid, focus
--              weights, a one-shot target hint, depth, skepticism, horizon,
--              length, visual density, tone, source preferences, audience
--              note). Advisory: Savant reads them and still decides.
--   budget_usd the weekly cap the legs check before each model call (was the
--              SAVANT_WEEKLY_BUDGET_USD env var, default 6; now 15).
-- The old writer_model / editor_model / notebook_model columns stay for the
-- issues already written and as a fallback; nothing new reads them.
alter table savant_prefs add column if not exists models jsonb not null default '{}'::jsonb;
alter table savant_prefs add column if not exists steer jsonb not null default '{}'::jsonb;
alter table savant_prefs add column if not exists budget_usd numeric(6,2) not null default 15;

-- Hypotheses get a horizon (the week by which they must be closed or
-- retired) and the status column goes back to meaning open or closed: the
-- latest reading lives in `updates`. 'retired' is a hypothesis withdrawn
-- without a verdict (a duplicate, or one no evidence can reach).
alter table savant_hypotheses add column if not exists horizon_week date;
alter table savant_hypotheses drop constraint if exists savant_hypotheses_status_check;
update savant_hypotheses set status = 'open' where status in ('strengthened', 'weakened');
alter table savant_hypotheses add constraint savant_hypotheses_status_check check (status in ('open', 'closed', 'retired'));
