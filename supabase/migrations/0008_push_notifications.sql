-- Background Web Push notifications for organizers (collection reminders, member payment reports, payout ready).
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.

-- Each signed-in device that opted in to push notifications.
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text not null,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, endpoint)
);
create index push_subscriptions_owner on public.push_subscriptions (owner_id);

-- Which notification categories each organizer wants.
create table public.push_preferences (
  owner_id   uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  reminders  boolean not null default true,
  reports    boolean not null default true,
  payouts    boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Shared secret token used by pg_cron and Database Webhooks to invoke push-send and push-report.
create table public.push_runner (
  id    boolean primary key default true check (id),
  token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.push_runner default values;

-- Deduplication log so the same scheduled notification is never sent twice for a circle and round.
create table public.push_log (
  id         bigint generated always as identity primary key,
  owner_id   uuid not null references auth.users (id) on delete cascade,
  circle_id  text not null,
  round      integer not null,
  kind       text not null check (kind in ('due_soon', 'due_today', 'overdue', 'payout_ready')),
  created_at timestamptz not null default now(),
  unique (owner_id, circle_id, round, kind)
);

-- Tracks whether a member payment report has already triggered a push notification.
alter table public.payment_reports add column if not exists notified_at timestamptz;

alter table public.push_subscriptions enable row level security;
alter table public.push_preferences   enable row level security;
alter table public.push_runner        enable row level security; -- server only
alter table public.push_log           enable row level security; -- server only

create policy "Read own subscriptions" on public.push_subscriptions for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Add own subscriptions" on public.push_subscriptions for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "Update own subscriptions" on public.push_subscriptions for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "Delete own subscriptions" on public.push_subscriptions for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "Read own push preferences" on public.push_preferences for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Add own push preferences" on public.push_preferences for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "Update own push preferences" on public.push_preferences for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

revoke all on public.push_subscriptions, public.push_preferences, public.push_runner, public.push_log from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update on public.push_preferences to authenticated;

grant select, delete on public.push_subscriptions to service_role;
grant select on public.push_preferences, public.push_runner, public.payouts to service_role;
grant select, insert, delete on public.push_log to service_role;
grant update (notified_at) on public.payment_reports to service_role;
