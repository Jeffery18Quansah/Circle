-- Members pay online (Paystack split payments to the organizer's own account), and members sign in to see their groups.
-- See docs/superpowers/specs/2026-12-18-online-payments-design.md.

-- ---------- phone numbers people have proved are theirs ----------

-- A number as the app writes it for SMS: digits, country code first (src/lib/phone.ts internationalNumber).
create or replace function public.intl_phone(p_phone text, p_currency text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  t text := btrim(coalesce(p_phone, ''));
  d text := regexp_replace(btrim(coalesce(p_phone, '')), '\D', '', 'g');
  l text;
  code text;
begin
  if length(d) < 7 then return null; end if;
  if left(t, 1) = '+' then return d; end if;
  if left(d, 2) = '00' then return substr(d, 3); end if;
  l := regexp_replace(d, '^0', '');
  if length(l) > 10 then return l; end if;
  code := case p_currency
    when 'GHS' then '233' when 'NGN' then '234' when 'KES' then '254' when 'ZAR' then '27'
    when 'USD' then '1' when 'GBP' then '44' when 'INR' then '91' end;
  return case when code is null then null else code || l end;
end;
$$;

-- Finding a member by number: the last 9 digits narrow it down, then intl_phone decides.
create index if not exists members_phone_tail on public.members (right(regexp_replace(phone, '\D', '', 'g'), 9))
  where phone is not null and not deleted;

-- Codes texted to a number. Only the server functions read or write these.
create table public.phone_codes (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  phone      text not null,
  code_hash  text not null,
  attempts   integer not null default 0,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index phone_codes_user on public.phone_codes (user_id, created_at);
create index phone_codes_phone on public.phone_codes (phone, created_at);

create table public.verified_phones (
  user_id     uuid not null references auth.users (id) on delete cascade,
  phone       text not null check (phone ~ '^[0-9]{8,15}$'),
  verified_at timestamptz not null default now(),
  primary key (user_id, phone)
);
create index verified_phones_phone on public.verified_phones (phone);

alter table public.phone_codes     enable row level security;
alter table public.verified_phones enable row level security;

create policy "Read own numbers" on public.verified_phones for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Remove own numbers" on public.verified_phones for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.phone_codes, public.verified_phones from anon, authenticated;
grant select, delete on public.verified_phones to authenticated;
grant select, insert, update on public.phone_codes to service_role;
grant select, insert on public.verified_phones to service_role;
grant select on public.members, public.circles, public.share_links to service_role;

-- The groups someone is in, found by their proved numbers. Not their own circles, the sample, or ones they left.
create or replace function public.my_groups()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(g.row order by g.active desc, g.name), '[]'::jsonb)
  from (
    select distinct on (c.owner_id, c.id)
      c.status = 'active' as active,
      c.name,
      jsonb_build_object(
        'name', c.name, 'color', c.color, 'currency', c.currency, 'amount', c.amount, 'status', c.status,
        'memberName', m.name,
        'token', (select l.token from public.share_links l
                  where l.owner_id = c.owner_id and l.circle_id = c.id and l.revoked_at is null limit 1)
      ) as row
    from public.verified_phones v
    join public.members m
      on m.phone is not null and not m.deleted and m.left_round is null
     and right(regexp_replace(m.phone, '\D', '', 'g'), 9) = right(v.phone, 9)
    join public.circles c
      on c.owner_id = m.owner_id and c.id = m.circle_id and not c.deleted and not coalesce(c.sample, false)
    where v.user_id = (select auth.uid())
      and c.owner_id <> (select auth.uid())
      and public.intl_phone(m.phone, c.currency) = v.phone
    order by c.owner_id, c.id
  ) g;
$$;

revoke execute on function public.my_groups() from public, anon;
grant execute on function public.my_groups() to authenticated;

-- ---------- payments online ----------

-- Circle's rates, read on every payment. Change them with e.g. update public.collect_settings set circle_percent = 2.5;
create table public.collect_settings (
  id               boolean primary key default true check (id),
  enabled          boolean not null default true,
  circle_percent   numeric not null default 2 check (circle_percent >= 0 and circle_percent < 20),
  paystack_percent numeric not null default 1.95 check (paystack_percent >= 0 and paystack_percent < 20),
  cap_minor        integer check (cap_minor >= 0) -- null: no cap on Circle's share
);
insert into public.collect_settings default values;

-- Where an organizer's money goes: their Paystack subaccount. Written only by the collect-setup function.
create table public.collect_accounts (
  owner_id        uuid primary key references auth.users (id) on delete cascade,
  subaccount_code text not null,
  kind            text not null check (kind in ('momo', 'bank')),
  bank_code       text not null,
  bank_name       text not null,
  account_last4   text not null,
  account_name    text not null,  -- the name Paystack has for the account
  confirmed_at    timestamptz,    -- the organizer said the name is theirs
  pending         jsonb,          -- a changed account, waiting to be confirmed; payments keep going to the one above
  updated_at      timestamptz not null default now()
);

-- Which circles take payments online.
create table public.collect_circles (
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  circle_id  text not null,
  enabled    boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (owner_id, circle_id)
);
create trigger touch_updated_at before insert or update on public.collect_circles
  for each row execute function public.touch_updated_at();

-- One row per checkout. Amounts in pesewas. Kept for the books even if the organizer's account goes.
create table public.collect_payments (
  reference    text primary key check (reference ~ '^pay-[a-f0-9-]{36}$'),
  owner_id     uuid references auth.users (id) on delete set null,
  circle_id    text not null,
  member_id    text not null,
  round        integer not null check (round >= 0),
  amount_minor integer not null check (amount_minor > 0), -- to the organizer
  circle_minor integer not null check (circle_minor >= 0), -- Circle's share
  total_minor  integer not null check (total_minor >= amount_minor), -- what the member pays
  currency     text not null,
  status       text not null default 'started' check (status in ('started', 'abandoned', 'paid', 'recorded')),
  created_at   timestamptz not null default now(),
  paid_at      timestamptz,
  recorded_at  timestamptz,  -- the organizer's phone added it to their books
  notified_at  timestamptz,
  checkout_url text          -- Paystack's page, so tapping Pay again reopens it instead of starting a second one
);
-- One open checkout per person per round, so a double tap can't start two.
create unique index collect_payments_one_open on public.collect_payments (owner_id, circle_id, member_id, round)
  where status = 'started';
create index collect_payments_waiting on public.collect_payments (owner_id, status);
create index collect_payments_circle on public.collect_payments (owner_id, circle_id, status);

alter table public.collect_settings enable row level security;
alter table public.collect_accounts enable row level security;
alter table public.collect_circles  enable row level security;
alter table public.collect_payments enable row level security;

create policy "Read own payout account" on public.collect_accounts for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Read own collecting" on public.collect_circles for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Read own online payments" on public.collect_payments for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.collect_settings, public.collect_accounts, public.collect_circles, public.collect_payments from anon, authenticated;
grant select on public.collect_accounts to authenticated;
grant select on public.collect_circles to authenticated; -- changed only through set_collecting() below
grant select on public.collect_payments to authenticated;

grant select on public.collect_settings, public.collect_circles to service_role;
grant select, insert, update on public.collect_accounts, public.collect_payments to service_role;
grant select on public.payments, public.push_subscriptions, public.push_preferences to service_role;

-- Turns paying online on or off for one of the organizer's own circles.
create or replace function public.set_collecting(p_circle_id text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.circles where owner_id = (select auth.uid()) and id = p_circle_id and not deleted
  ) then
    raise exception 'circle_not_synced';
  end if;
  insert into public.collect_circles (owner_id, circle_id, enabled) values ((select auth.uid()), p_circle_id, p_enabled)
  on conflict (owner_id, circle_id) do update set enabled = excluded.enabled;
end;
$$;

revoke execute on function public.set_collecting(text, boolean) from public, anon;
grant execute on function public.set_collecting(text, boolean) to authenticated;

-- Is this circle taking payments online right now? Returns the rates, or null.
create or replace function public.collect_fees(p_owner uuid, p_circle_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('circlePercent', s.circle_percent, 'paystackPercent', s.paystack_percent, 'capMinor', s.cap_minor)
  from public.collect_settings s
  join public.collect_circles cc on cc.owner_id = p_owner and cc.circle_id = p_circle_id and cc.enabled
  join public.collect_accounts a on a.owner_id = p_owner and a.confirmed_at is not null
  join public.circles c on c.owner_id = p_owner and c.id = p_circle_id and not c.deleted
  where s.enabled and c.currency = 'GHS';
$$;

revoke execute on function public.collect_fees(uuid, text) from public, anon, authenticated;
grant execute on function public.collect_fees(uuid, text) to service_role;

-- Online payments Paystack confirmed that the organizer's books don't show yet: not recorded, or recorded
-- on their phone but not sent up yet (the payment row hasn't changed since).
create or replace function public.unrecorded_online(p_owner uuid, p_circle_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('round', cp.round, 'memberId', cp.member_id, 'amount', cp.amount_minor / 100.0)), '[]'::jsonb)
  from public.collect_payments cp
  where cp.owner_id = p_owner and cp.circle_id = p_circle_id
    and (cp.status = 'paid'
         or (cp.status = 'recorded' and not exists (
               select 1 from public.payments p
               where p.owner_id = cp.owner_id and p.circle_id = cp.circle_id and p.round = cp.round
                 and p.member_id = cp.member_id and p.updated_at >= cp.recorded_at)));
$$;

revoke execute on function public.unrecorded_online(uuid, text) from public, anon, authenticated;
grant execute on function public.unrecorded_online(uuid, text) to service_role;

-- Marks a checkout paid, once. Paystack may send the same event several times, and the return page asks too.
-- Returns the row when this call is the one that marked it, otherwise null.
create or replace function public.complete_member_payment(p_reference text, p_amount_minor integer, p_currency text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.collect_payments;
begin
  select * into p from public.collect_payments where reference = p_reference for update;
  if not found or p.status in ('paid', 'recorded') or p_amount_minor < p.total_minor or p_currency <> p.currency then
    return null;
  end if;
  update public.collect_payments set status = 'paid', paid_at = now() where reference = p_reference
  returning * into p;
  return to_jsonb(p);
end;
$$;

revoke execute on function public.complete_member_payment(text, integer, text) from public, anon, authenticated;
grant execute on function public.complete_member_payment(text, integer, text) to service_role;

-- The organizer's phone claims a paid payment before adding it to its books, so two phones can't both add it.
create or replace function public.claim_online_payment(p_reference text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.collect_payments set status = 'recorded', recorded_at = now()
   where reference = p_reference and owner_id = (select auth.uid()) and status = 'paid';
  return found;
end;
$$;

revoke execute on function public.claim_online_payment(text) from public, anon;
grant execute on function public.claim_online_payment(text) to authenticated;

-- ---------- the member page ----------

-- The same as in 0005, plus `collect` (the rates when the circle takes payments online, else null)
-- and `online` (confirmed online payments the organizer's books don't show yet).
create or replace function public.get_shared_circle(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l public.share_links;
  c public.circles;
begin
  select * into l from public.share_links where token = p_token and revoked_at is null;
  if not found then
    return null;
  end if;

  select * into c from public.circles where owner_id = l.owner_id and id = l.circle_id and not deleted;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'circle', jsonb_build_object(
      'name', c.name, 'amount', c.amount, 'currency', c.currency, 'frequency', c.frequency,
      'startDate', c.start_date, 'color', c.color, 'currentRound', c.current_round, 'status', c.status,
      'feeType', c.fee_type, 'feeValue', c.fee_value
    ),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'position', m.position, 'turns', m.turns,
        'joinedRound', m.joined_round, 'leftRound', m.left_round
      ) order by m.position)
      from public.members m
      where m.owner_id = l.owner_id and m.circle_id = c.id and not m.deleted
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'round', p.round, 'memberId', p.member_id, 'paidAt', p.paid_at_ms, 'amount', p.amount, 'fine', p.fine
      ))
      from public.payments p
      where p.owner_id = l.owner_id and p.circle_id = c.id and not p.deleted
    ), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'round', o.round, 'memberId', o.member_id, 'amount', o.amount, 'fee', o.fee, 'paidAt', o.paid_at_ms
      ))
      from public.payouts o
      where o.owner_id = l.owner_id and o.circle_id = c.id and not o.deleted
    ), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('at', e.at_ms, 'text', e.text) order by e.at_ms desc)
      from public.events e
      where e.owner_id = l.owner_id and e.circle_id = c.id and e.kind <> 'proof'
    ), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object('round', r.round, 'memberId', r.member_id, 'amount', r.amount))
      from public.payment_reports r
      where r.owner_id = l.owner_id and r.circle_id = c.id and r.status = 'pending'
    ), '[]'::jsonb),
    'collect', public.collect_fees(l.owner_id, c.id),
    'online', public.unrecorded_online(l.owner_id, c.id),
    'updatedAt', (
      select max(t.updated_at) from (
        select c.updated_at
        union all select updated_at from public.members  where owner_id = l.owner_id and circle_id = c.id
        union all select updated_at from public.payments where owner_id = l.owner_id and circle_id = c.id
        union all select updated_at from public.payouts  where owner_id = l.owner_id and circle_id = c.id
      ) t
    )
  );
end;
$$;

revoke execute on function public.get_shared_circle(text) from public;
grant execute on function public.get_shared_circle(text) to anon, authenticated;
