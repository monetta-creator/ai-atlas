-- 0091_research_questions.sql — what the research is arguing about.
--
-- A handful of open questions a builder of AI products faces, each with two
-- named sides and the papers that land on each (lib/research/preprint/
-- questions.ts). Refreshed weekly: a question keeps its id while the argument
-- is live, and `live` goes false when it settles or goes quiet. papers is
-- [{paper_id, side: 'a' | 'b' | 'between', why}].

create table research_questions (
  id         uuid primary key default gen_random_uuid(),
  question   text not null,
  side_a     text not null,
  side_b     text not null,
  summary    text not null,
  papers     jsonb not null default '[]'::jsonb,
  position   int not null default 0,
  live       boolean not null default true,
  model      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on research_questions (live, position);
alter table research_questions enable row level security;
