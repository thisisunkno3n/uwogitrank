-- UWO GitRank initial schema.
-- Run this once in the Supabase SQL editor on the free tier.
-- The application does not apply migrations itself, and it never connects during tests.
--
-- Row level security is on and there are no policies, so the anon key cannot read or write.
-- The app connects with DATABASE_URL as the database owner, which bypasses row level security.
-- Do not turn row level security off. Do not add a policy for anon or authenticated.

create extension if not exists pgcrypto;

create table users (
  id uuid primary key default gen_random_uuid(),
  github_id bigint not null unique,
  login text not null,
  display_name text,
  avatar_url text,
  html_url text,
  faculty_slug text,
  program_slug text,
  elo integer not null default 1200,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_login_shape check (login ~ '^[A-Za-z0-9-]{1,39}$')
);

create unique index users_login_lower_idx on users (lower(login));
create index users_verified_idx on users (verified_at) where verified_at is not null;
create index users_faculty_idx on users (faculty_slug, program_slug);

comment on column users.elo is 'Battle rating. Starts at 1200. The app applies K = 32.';

create table verified_emails (
  email text primary key,
  user_id uuid not null references users (id) on delete cascade,
  source text not null check (source in ('github', 'code')),
  verified_at timestamptz not null
);

create table verification_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index verification_codes_user_created_idx on verification_codes (user_id, created_at desc);

create table github_stats (
  user_id uuid primary key references users (id) on delete cascade,
  stars integer not null default 0,
  merged_prs integer not null default 0,
  commits integer not null default 0,
  stars_capped boolean not null default false,
  merged_prs_capped boolean not null default false,
  commits_capped boolean not null default false,
  has_successful_fetch boolean not null default false,
  fetched_at timestamptz,
  fetch_error text,
  constraint github_stats_nonnegative check (stars >= 0 and merged_prs >= 0 and commits >= 0)
);

create index github_stats_fetched_idx on github_stats (fetched_at);

create table endorsements (
  endorser_id uuid not null references users (id) on delete cascade,
  endorsee_id uuid not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (endorser_id, endorsee_id),
  constraint endorsements_no_self check (endorser_id <> endorsee_id)
);

create index endorsements_endorsee_idx on endorsements (endorsee_id);

create table stat_snapshots (
  user_id uuid not null references users (id) on delete cascade,
  captured_on date not null,
  stars integer not null,
  merged_prs integer not null,
  commits integer not null,
  endorsements integer not null,
  elo integer not null,
  rank_score double precision not null,
  primary key (user_id, captured_on),
  constraint stat_snapshots_nonnegative check (
    stars >= 0 and merged_prs >= 0 and commits >= 0 and endorsements >= 0
  )
);

create index stat_snapshots_captured_idx on stat_snapshots (captured_on);

create table battles (
  id uuid primary key default gen_random_uuid(),
  voter_id uuid not null references users (id) on delete cascade,
  left_user_id uuid not null references users (id) on delete cascade,
  right_user_id uuid not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint battles_distinct_players check (left_user_id <> right_user_id),
  constraint battles_voter_not_player check (voter_id <> left_user_id and voter_id <> right_user_id)
);

create table battle_votes (
  battle_id uuid not null references battles (id) on delete cascade,
  voter_id uuid not null references users (id) on delete cascade,
  winner_id uuid not null references users (id),
  pair_key text not null,
  vote_day date not null,
  created_at timestamptz not null default now(),
  primary key (battle_id, voter_id)
);

create unique index battle_votes_one_pair_per_day on battle_votes (voter_id, pair_key, vote_day);

create table job_locks (
  name text primary key,
  locked_until timestamptz not null
);

do $$
declare
  rel text;
begin
  foreach rel in array array[
    'users',
    'verified_emails',
    'verification_codes',
    'github_stats',
    'endorsements',
    'stat_snapshots',
    'battles',
    'battle_votes',
    'job_locks'
  ]
  loop
    execute format('alter table %I enable row level security', rel);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all privileges on table %I from anon', rel);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all privileges on table %I from authenticated', rel);
    end if;
  end loop;
end $$;
