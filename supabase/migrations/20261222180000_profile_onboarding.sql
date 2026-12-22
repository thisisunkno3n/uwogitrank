-- Western Git Rank profile, dual-degree, and onboarding columns.
-- Safe to re-run. Does not turn row level security off and does not add policies.
-- The app still connects as the database owner through DATABASE_URL.

alter table users add column if not exists full_name text;
alter table users add column if not exists alias text;
alter table users add column if not exists display_preference text;
alter table users add column if not exists secondary_faculty_slug text;
alter table users add column if not exists secondary_program_slug text;
alter table users add column if not exists x_url text;
alter table users add column if not exists linkedin_url text;
alter table users add column if not exists website_url text;
alter table users add column if not exists custom_avatar_url text;
alter table users add column if not exists onboarding_completed_at timestamptz;

update users
set display_preference = 'name'
where display_preference is null;

alter table users alter column display_preference set default 'name';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'users_full_name_len'
  ) then
    alter table users
      add constraint users_full_name_len
      check (full_name is null or char_length(full_name) <= 80);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'users_alias_len'
  ) then
    alter table users
      add constraint users_alias_len
      check (alias is null or char_length(alias) <= 32);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'users_display_preference_chk'
  ) then
    alter table users
      add constraint users_display_preference_chk
      check (display_preference in ('name', 'alias'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'users_secondary_pair_chk'
  ) then
    alter table users
      add constraint users_secondary_pair_chk
      check (
        (secondary_faculty_slug is null and secondary_program_slug is null)
        or (secondary_faculty_slug is not null and secondary_program_slug is not null)
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'users_secondary_differs_chk'
  ) then
    alter table users
      add constraint users_secondary_differs_chk
      check (
        secondary_faculty_slug is null
        or faculty_slug is null
        or program_slug is null
        or secondary_faculty_slug <> faculty_slug
        or secondary_program_slug <> program_slug
      );
  end if;
end $$;

alter table users alter column display_preference set not null;

create index if not exists users_secondary_faculty_idx
  on users (secondary_faculty_slug, secondary_program_slug);

update users
set onboarding_completed_at = coalesce(verified_at, now())
where verified_at is not null
  and faculty_slug is not null
  and program_slug is not null
  and onboarding_completed_at is null;

comment on column users.full_name is 'Student-chosen name. GitHub login never overwrites this.';
comment on column users.alias is 'Optional public alias, at most 32 characters.';
comment on column users.display_preference is 'name or alias. Defaults to name.';
comment on column users.onboarding_completed_at is 'Set when a verified student finishes onboarding with a primary faculty and program.';

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    insert into storage.buckets (id, name, public)
    values ('avatars', 'avatars', true)
    on conflict (id) do nothing;
  end if;
end $$;

alter table users enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all privileges on table users from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all privileges on table users from authenticated';
  end if;
end $$;
