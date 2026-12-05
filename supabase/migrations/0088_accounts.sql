-- 0088: sign-in accounts (docs/auth.md).
-- Admin-provisioned people sign in with email + password + an authenticator
-- app. No self-registration, no email sending: an admin creates the account
-- and hands over a one-time setup link. Additive only; nothing existing
-- changes. RLS on with no policies, like every table here (the app role
-- bypasses it; nothing else reads these).

create table if not exists accounts (
  id                   uuid primary key default gen_random_uuid(),
  email                text not null check (email = lower(btrim(email)) and length(email) between 3 and 254),
  name                 text not null check (length(btrim(name)) between 1 and 120),
  role                 text not null check (role in ('admin', 'member')),
  status               text not null default 'invited' check (status in ('invited', 'active', 'disabled')),
  -- scrypt$<log2N>$<r>$<p>$<salt>$<hash> (lib/accounts/core.ts)
  password_hash        text,
  -- AES-256-GCM sealed TOTP seed, key derived from AUTH_SECRET, bound to id
  totp_secret_enc      text,
  -- last accepted TOTP time step: a code is usable once
  totp_last_step       bigint,
  -- members reach the keyholder tier through their own (never shown) access key row
  portal_key_id        uuid unique references portal_keys(id) on delete set null,
  created_by           uuid references accounts(id) on delete set null,
  created_at           timestamptz not null default now(),
  activated_at         timestamptz,
  password_changed_at  timestamptz,
  last_login_at        timestamptz,
  disabled_at          timestamptz,
  constraint accounts_active_has_factors
    check (status <> 'active' or (password_hash is not null and totp_secret_enc is not null))
);
create unique index if not exists accounts_email_key on accounts (email);
alter table accounts enable row level security;

create table if not exists account_sessions (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references accounts(id) on delete cascade,
  -- sha256 of the 256-bit cookie token; the token itself is never stored
  token_hash      text not null unique,
  created_at      timestamptz not null default now(),
  -- when the full (password + code) sign-in happened; the overall timeout runs from here
  mfa_at          timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  expires_at      timestamptz not null,
  idle_exempt     boolean not null default false,
  via             text not null default 'login' check (via in ('login', 'recovery', 'setup', 'resume', 'cli')),
  revoked_at      timestamptz,
  revoked_reason  text,
  ip              text,
  user_agent      text
);
create index if not exists account_sessions_live on account_sessions (account_id, created_at desc) where revoked_at is null;
alter table account_sessions enable row level security;

create table if not exists account_setup_tokens (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references accounts(id) on delete cascade,
  token_hash  text not null unique,
  created_by  uuid references accounts(id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  revoked_at  timestamptz
);
create index if not exists account_setup_tokens_account on account_setup_tokens (account_id);
alter table account_setup_tokens enable row level security;

create table if not exists account_recovery_codes (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references accounts(id) on delete cascade,
  code_hash   text not null,
  created_at  timestamptz not null default now(),
  used_at     timestamptz,
  unique (account_id, code_hash)
);
alter table account_recovery_codes enable row level security;

-- Append-only audit trail of every sign-in event. Also the lockout counter:
-- failures are counted from here by email and by client address, so the
-- limit holds across serverless instances and treats unknown emails the same
-- as real ones.
create table if not exists auth_events (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  account_id  uuid references accounts(id) on delete set null,
  email       text,
  event       text not null,
  ok          boolean not null,
  ip          text,
  user_agent  text,
  detail      jsonb
);
create index if not exists auth_events_email_at on auth_events (email, at desc);
create index if not exists auth_events_ip_fail on auth_events (ip, at desc) where not ok;
create index if not exists auth_events_account_at on auth_events (account_id, at desc);
create index if not exists auth_events_at on auth_events (at desc);
alter table auth_events enable row level security;

-- Robot-check challenges already accepted (single use until they expire).
create table if not exists auth_pow_spent (
  challenge   text primary key,
  expires_at  timestamptz not null
);
create index if not exists auth_pow_spent_expires on auth_pow_spent (expires_at);
alter table auth_pow_spent enable row level security;
