-- Automatic SMS reminders, for organizers with Pro. Sent through Africa's Talking by supabase/functions/sms-send.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
-- The app hides the feature until you switch it on:
--   update public.sms_settings set enabled = true;
-- and the same line with `false` stops every text at once.

create table public.sms_settings (
  id            boolean primary key default true check (id), -- only one row
  enabled       boolean not null default false,
  monthly_limit integer not null default 100 check (monthly_limit >= 0) -- texts per organizer per calendar month
);
insert into public.sms_settings default values;

-- The password the daily schedule uses to start the sender. Made here, so there's nothing to copy around.
create table public.sms_runner (
  id    boolean primary key default true check (id),
  token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.sms_runner default values;

-- Circles with automatic texts. The organizer says members agreed when they turn it on.
create table public.sms_circles (
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  circle_id      text not null,
  enabled        boolean not null,
  organizer_name text not null check (char_length(btrim(organizer_name)) between 1 and 40), -- signs each text
  primary key (owner_id, circle_id)
);

-- Every text. One per person, round and kind, so nobody gets the same reminder twice.
create table public.sms_messages (
  id         bigint generated always as identity primary key,
  owner_id   uuid not null references auth.users (id) on delete cascade,
  circle_id  text not null,
  member_id  text not null,
  round      integer not null,
  kind       text not null check (kind in ('before', 'late')),
  status     text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  detail     text,
  created_at timestamptz not null default now(),
  unique (owner_id, circle_id, member_id, round, kind)
);
create index sms_messages_recent on public.sms_messages (owner_id, created_at);

alter table public.sms_settings enable row level security;
alter table public.sms_runner   enable row level security; -- no rules: only the server can read it
alter table public.sms_circles  enable row level security;
alter table public.sms_messages enable row level security;

create policy "Anyone can read settings" on public.sms_settings for select to anon, authenticated using (true);
create policy "Read own circles" on public.sms_circles for select to authenticated using (owner_id = (select auth.uid()));
create policy "Add own circles" on public.sms_circles for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Change own circles" on public.sms_circles for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "Read own messages" on public.sms_messages for select to authenticated using (owner_id = (select auth.uid()));

revoke all on public.sms_settings, public.sms_runner, public.sms_circles, public.sms_messages from anon, authenticated;
grant select on public.sms_settings to anon, authenticated;
grant select, insert, update on public.sms_circles to authenticated;
grant select on public.sms_messages to authenticated;

grant select on public.sms_settings, public.sms_runner, public.sms_circles to service_role;
grant select, update, delete on public.sms_messages to service_role;
grant select on public.circles, public.members, public.payments, public.payment_reports, public.pro_access to service_role;

-- Reserves one text before it's sent. Returns its id, or null when it must not go out:
-- already sent, texts switched off, no Pro, or the month's limit reached.
create or replace function public.claim_sms(p_owner uuid, p_circle_id text, p_member_id text, p_round integer, p_kind text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_id bigint;
begin
  -- One at a time per organizer, so two runs at once can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 0));

  select monthly_limit into v_limit from public.sms_settings where enabled;
  if not found
    or not exists (select 1 from public.sms_circles where owner_id = p_owner and circle_id = p_circle_id and enabled)
    or not exists (select 1 from public.pro_access where owner_id = p_owner and paid_until > now())
    or (select count(*) from public.sms_messages
        where owner_id = p_owner and status <> 'failed' and created_at >= date_trunc('month', now())) >= v_limit
  then
    return null;
  end if;

  insert into public.sms_messages (owner_id, circle_id, member_id, round, kind)
  values (p_owner, p_circle_id, p_member_id, p_round, p_kind)
  on conflict do nothing
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.claim_sms(uuid, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.claim_sms(uuid, text, text, integer, text) to service_role;
