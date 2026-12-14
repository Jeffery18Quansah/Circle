-- Phase 2a: a cloud copy of each organizer's circles.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
--
-- The tables mirror the phone's tables (src/lib/db.ts). Every row belongs to one account (owner_id),
-- and the access rules below mean an account can only ever see and change its own rows.
-- Rows are never deleted: the app sets `deleted = true`, so other phones learn about the removal.

-- Keeps updated_at current, so a phone can ask "what changed since I last looked?".
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table public.circles (
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id            text not null,
  name          text not null,
  amount        numeric not null,
  currency      text not null,
  frequency     text not null check (frequency in ('weekly', 'biweekly', 'monthly')),
  start_date    text not null,             -- yyyy-mm-dd, kept as text exactly like the phone
  color         text not null,
  current_round integer not null,
  status        text not null check (status in ('active', 'complete')),
  sample        boolean,
  created_at_ms bigint not null,           -- milliseconds, like the phone
  updated_at    timestamptz not null default now(),
  deleted       boolean not null default false,
  primary key (owner_id, id)
);

create table public.members (
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id            text not null,
  circle_id     text not null,
  name          text not null,
  phone         text,
  position      integer not null,
  joined_round  integer,
  left_round    integer,
  updated_at    timestamptz not null default now(),
  deleted       boolean not null default false,
  primary key (owner_id, id)
);

create table public.payments (
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id            text not null,
  circle_id     text not null,
  round         integer not null,
  member_id     text not null,
  paid_at_ms    bigint not null,
  amount        numeric,
  reference     text,
  has_photo     boolean,
  updated_at    timestamptz not null default now(),
  deleted       boolean not null default false,
  primary key (owner_id, id)
);

create table public.payouts (
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id            text not null,
  circle_id     text not null,
  round         integer not null,
  member_id     text not null,
  amount        numeric not null,
  paid_at_ms    bigint not null,
  updated_at    timestamptz not null default now(),
  deleted       boolean not null default false,
  primary key (owner_id, id)
);

-- The change history. Add-only: there is no rule that allows changing or deleting a row.
create table public.events (
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id            text not null,
  circle_id     text not null,
  at_ms         bigint not null,
  kind          text not null,
  text          text not null,
  updated_at    timestamptz not null default now(),
  deleted       boolean not null default false,
  primary key (owner_id, id)
);

-- Receipt photos, as small JPEG data URLs (about 150 KB each).
create table public.photos (
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id            text not null,
  circle_id     text not null,
  data_url      text not null check (data_url like 'data:image/%'),
  updated_at    timestamptz not null default now(),
  deleted       boolean not null default false,
  primary key (owner_id, id)
);

-- Same setup for every table: updated_at trigger, an index for "changed since", and access rules.
do $$
declare
  t text;
begin
  foreach t in array array['circles', 'members', 'payments', 'payouts', 'events', 'photos'] loop
    execute format(
      'create trigger touch_updated_at before insert or update on public.%I
         for each row execute function public.touch_updated_at()', t);
    execute format('create index %I on public.%I (owner_id, updated_at)', t || '_changed_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "Read own rows" on public.%I for select to authenticated
         using (owner_id = (select auth.uid()))', t);
    execute format(
      'create policy "Add own rows" on public.%I for insert to authenticated
         with check (owner_id = (select auth.uid()))', t);
    if t <> 'events' then
      execute format(
        'create policy "Change own rows" on public.%I for update to authenticated
           using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
    end if;
  end loop;
end;
$$;
