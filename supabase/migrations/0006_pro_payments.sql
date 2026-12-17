-- Circle Pro, paid with Paystack (mobile money or card).
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
--
-- Mobile money can't be charged again automatically, so Pro is a pass: one payment adds a month or a year.
-- People can only read these tables. Only the server functions in supabase/functions write to them,
-- so nobody can give themselves Pro.

-- What Pro costs, in the smallest unit (pesewas): 2000 = GH₵20. Change a price with, for example:
--   update public.pro_prices set amount_minor = 3000 where plan = 'monthly';
create table public.pro_prices (
  plan         text primary key check (plan in ('monthly', 'yearly')),
  amount_minor integer not null check (amount_minor > 0),
  currency     text not null default 'GHS'
);
insert into public.pro_prices (plan, amount_minor) values ('monthly', 2000), ('yearly', 20000);

create table public.pro_access (
  owner_id   uuid primary key references auth.users (id) on delete cascade,
  paid_until timestamptz not null
);

-- One row per checkout. Kept for the books even if the account is deleted.
create table public.pro_payments (
  reference    text primary key,
  owner_id     uuid references auth.users (id) on delete set null,
  plan         text not null check (plan in ('monthly', 'yearly')),
  amount_minor integer not null,
  currency     text not null,
  status       text not null default 'started' check (status in ('started', 'paid')),
  created_at   timestamptz not null default now(),
  paid_at      timestamptz
);

alter table public.pro_prices   enable row level security;
alter table public.pro_access   enable row level security;
alter table public.pro_payments enable row level security;

create policy "Anyone can read prices" on public.pro_prices for select to anon, authenticated using (true);
create policy "Read own access" on public.pro_access for select to authenticated using (owner_id = (select auth.uid()));
create policy "Read own payments" on public.pro_payments for select to authenticated using (owner_id = (select auth.uid()));

grant select on public.pro_prices to anon, authenticated;
grant select on public.pro_access, public.pro_payments to authenticated;
grant select on public.pro_prices to service_role;
grant select, insert on public.pro_payments to service_role;

-- Marks a checkout paid and adds the time, once. Paystack may send the same event several times.
-- Returns false when there is nothing to do: unknown reference, already counted, or the wrong amount.
create or replace function public.complete_pro_payment(p_reference text, p_amount_minor integer, p_currency text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pro_payments;
  v_time interval;
begin
  select * into p from public.pro_payments where reference = p_reference for update;
  if not found or p.status = 'paid' or p_amount_minor < p.amount_minor or p_currency <> p.currency then
    return false;
  end if;

  update public.pro_payments set status = 'paid', paid_at = now() where reference = p_reference;
  if p.owner_id is null then
    return true; -- the account was deleted between paying and now
  end if;

  v_time := case p.plan when 'yearly' then interval '1 year' else interval '1 month' end;
  insert into public.pro_access as a (owner_id, paid_until) values (p.owner_id, now() + v_time)
  on conflict (owner_id) do update set paid_until = greatest(a.paid_until, now()) + v_time;
  return true;
end;
$$;

revoke execute on function public.complete_pro_payment(text, integer, text) from public, anon, authenticated;
grant execute on function public.complete_pro_payment(text, integer, text) to service_role;
