-- 0090_preprint_newsletters.sql — Preprint (the daily research brief) and the
-- newsletter recipients every Atlas newsletter sends to.
--
-- Preprint replaces the human review desk. The engine scores every pulled
-- paper for one reader (people building AI products inside a financial
-- services firm), publishes about five a weekday with no human gate, and
-- writes a living note per topic. papers.review_status keeps two meanings
-- only: 'tracked' = saved, 'dismissed' with review_basis null = hidden by the
-- maintainer. Bulk and policy dismissals from the old desk no longer hide a
-- paper, and no row is rewritten here.
--
-- Postgres forbids USING an enum value in the transaction that adds it (the
-- 0028 lesson); nothing below writes 'brief' or 'topics'.

alter type research_step_t add value if not exists 'brief';
alter type research_step_t add value if not exists 'topics';

-- The reader score: 0-100, one topic slug (lib/research/preprint/topics.ts),
-- and a plain one-line summary for papers worth listing.
alter table papers
  add column brief_score int check (brief_score between 0 and 100),
  add column brief_topic text,
  add column brief_line text,
  add column scored_by text,
  add column scored_at timestamptz;

create index papers_brief_rank_idx on papers (published_at desc, brief_score desc)
  where brief_score is not null;
create index papers_brief_topic_idx on papers (brief_topic, published_at desc)
  where brief_score >= 70;

-- Did this day's pull reach the end of its window? The next run's window
-- reaches back over every weekday whose pull did not (lib/research/window.ts).
alter table research_runs add column pull_ok boolean not null default false;
update research_runs set pull_ok = (scanned_count > 0) where day is not null;

-- One issue per weekday. 'building' holds finished items across engine
-- invocations; 'published' is what the site and the email read.
create table preprint_issues (
  id                uuid primary key default gen_random_uuid(),
  day               date not null unique,
  status            text not null default 'building' check (status in ('building', 'published')),
  papers_considered int not null default 0,
  picks             jsonb not null default '[]'::jsonb,
  published_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger trg_preprint_issues_updated before update on preprint_issues
  for each row execute function set_updated_at();
alter table preprint_issues enable row level security;

-- A paper appears in at most one issue, ever.
create table preprint_items (
  id         uuid primary key default gen_random_uuid(),
  issue_id   uuid not null references preprint_issues(id) on delete cascade,
  paper_id   uuid not null unique references papers(id) on delete cascade,
  position   int not null,
  headline   text not null,
  takeaway   text not null,
  why        text not null,
  but        text not null,
  topics     text[] not null default '{}',
  links      jsonb not null default '[]'::jsonb,
  notes      jsonb,
  model      text,
  created_at timestamptz not null default now(),
  unique (issue_id, position)
);
create index on preprint_items using gin (topics);
alter table preprint_items enable row level security;

-- "What we know now", one living note per topic, rewritten weekly.
create table preprint_topic_notes (
  topic      text primary key,
  points     jsonb not null default '[]'::jsonb,
  paper_ids  uuid[] not null default '{}',
  model      text,
  updated_at timestamptz not null default now()
);
alter table preprint_topic_notes enable row level security;

-- ---------------------------------------------------------------- newsletters
-- People who get Atlas email. Only the admin adds them; anyone can leave with
-- the link in any email.
create table newsletter_recipients (
  id                uuid primary key default gen_random_uuid(),
  email             text not null,
  name              text,
  status            text not null default 'active' check (status in ('active', 'paused', 'unsubscribed')),
  unsubscribe_token text not null unique,
  unsubscribed_at   timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index newsletter_recipients_email_key on newsletter_recipients (lower(email));
create trigger trg_newsletter_recipients_updated before update on newsletter_recipients
  for each row execute function set_updated_at();
alter table newsletter_recipients enable row level security;

create table newsletter_subscriptions (
  recipient_id uuid not null references newsletter_recipients(id) on delete cascade,
  newsletter   text not null check (newsletter in ('preprint', 'edition', 'savant')),
  created_at   timestamptz not null default now(),
  primary key (recipient_id, newsletter)
);
alter table newsletter_subscriptions enable row level security;

-- One row per email. The partial unique index is the double-send guard: a row
-- is claimed before the provider is called, so two overlapping cron windows
-- cannot mail one person the same issue twice. Test sends are exempt.
create table newsletter_sends (
  id           uuid primary key default gen_random_uuid(),
  newsletter   text not null check (newsletter in ('preprint', 'edition', 'savant')),
  issue_key    text not null,
  recipient_id uuid references newsletter_recipients(id) on delete set null,
  email        text not null,
  is_test      boolean not null default false,
  status       text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  attempts     int not null default 1,
  provider_id  text,
  error        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index newsletter_sends_once on newsletter_sends (newsletter, issue_key, recipient_id)
  where not is_test;
create index on newsletter_sends (created_at desc);
create trigger trg_newsletter_sends_updated before update on newsletter_sends
  for each row execute function set_updated_at();
alter table newsletter_sends enable row level security;
