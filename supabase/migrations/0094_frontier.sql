-- 0094_frontier.sql: the Frontier map (/research/frontier).
--
-- Preprint scores every paper for one reader, and that score alone cannot say
-- where the frontier is: it runs high in some topics and low in others, and
-- it says nothing about whether a paper is new ground. Two stored numbers per
-- listed paper fix that, both computed in code with no model call:
--   strength = where its score stands among its own topic's papers (0 to 1)
--   novelty  = how far it sits from the nearest earlier paper (cosine
--              distance between their embeddings; null until it has one)
-- A paper is "at the frontier" when it is strong for its topic and unlike
-- what came before (lib/research/frontier/core.ts has the rule).
create table frontier_points (
  paper_id     uuid primary key references papers(id) on delete cascade,
  topic        text not null,
  strength     numeric(5,4) not null,
  novelty      numeric(5,4),
  novelty_pct  numeric(5,4),
  frontier     boolean not null default false,
  computed_at  timestamptz not null default now()
);
create index frontier_points_frontier_idx on frontier_points (topic) where frontier;
alter table frontier_points enable row level security;

-- The nearest earlier work for a paper, by meaning. Not citations: arXiv does
-- not publish reference lists, so this is "the closest thing that came
-- before", and the page says so. rank 1 is the nearest.
create table paper_links (
  from_paper  uuid not null references papers(id) on delete cascade,
  to_paper    uuid not null references papers(id) on delete cascade,
  kind        text not null check (kind in ('earlier')),
  distance    numeric(5,4) not null,
  rank        smallint not null,
  created_at  timestamptz not null default now(),
  primary key (from_paper, to_paper, kind)
);
create index paper_links_to_idx on paper_links (to_paper, kind);
alter table paper_links enable row level security;

-- One row per issue day: where each topic and each open question stood.
-- Topic notes, question tallies and scores are overwritten in place, so
-- without this there is no "what moved since yesterday". rebuilt = filled in
-- afterwards from publication dates, not written on the day.
create table frontier_days (
  day         date primary key,
  payload     jsonb not null,
  rebuilt     boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table frontier_days enable row level security;

-- How an open question stood each time it was refreshed (research_questions
-- keeps only the latest state).
create table research_question_states (
  id           bigint generated always as identity primary key,
  question_id  uuid not null references research_questions(id) on delete cascade,
  as_of        date not null default current_date,
  summary      text not null,
  papers       jsonb not null,
  a            integer not null,
  b            integer not null,
  mid          integer not null,
  created_at   timestamptz not null default now(),
  unique (question_id, as_of)
);
alter table research_question_states enable row level security;

-- Which wording of the scoring instructions produced brief_score. Every score
-- so far is version 1; raise SCORE_VERSION in lib/research/preprint/core.ts
-- with any change to SCORE_SYSTEM so old and new scores can be told apart.
alter table papers add column score_version smallint not null default 1;

-- The map reads listed papers by date at three score bars.
create index if not exists papers_brief_score_day_idx on papers (published_at, brief_score) where brief_score >= 55;
