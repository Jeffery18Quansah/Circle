-- The admin back office (#/admin). See docs/superpowers/specs/2026-12-18-admin-back-office-design.md.
-- Who is an admin is decided here, never in the browser. Add one with:
--   insert into public.admins (user_id) select id from auth.users where email = 'someone@example.com';

create table public.admins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- Settings only the back office uses. Africa's Talking's price per text isn't stored with each text,
-- so SMS cost is estimated as texts × this price (pesewas, fractions allowed: 2.5 = GH₵0.025). Null: not set yet.
create table public.admin_settings (
  id             boolean primary key default true check (id),
  sms_cost_minor numeric check (sms_cost_minor >= 0 and sms_cost_minor = round(sms_cost_minor, 2))
);
insert into public.admin_settings default values;

-- Every change made from the back office.
create table public.admin_log (
  id      bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default now(),
  change  jsonb not null -- {"key": {"from": old, "to": new}, ...}
);

alter table public.admins         enable row level security;
alter table public.admin_settings enable row level security;
alter table public.admin_log      enable row level security;
revoke all on public.admins, public.admin_settings, public.admin_log from anon, authenticated;

-- For the Settings link only. Every admin function checks again itself.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create or replace function public.admin_settings_json()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'collectEnabled',  cs.enabled,
    'circlePercent',   cs.circle_percent,
    'paystackPercent', cs.paystack_percent,
    'capMinor',        cs.cap_minor,
    'proMonthlyMinor', (select amount_minor from public.pro_prices where plan = 'monthly'),
    'proYearlyMinor',  (select amount_minor from public.pro_prices where plan = 'yearly'),
    'smsEnabled',      ss.enabled,
    'smsMonthlyLimit', ss.monthly_limit,
    'smsCostMinor',    (select sms_cost_minor from public.admin_settings)
  )
  from public.collect_settings cs, public.sms_settings ss;
$$;

-- Everything the back office shows, in one call.
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month timestamptz := date_trunc('month', now());
  v_totals jsonb := '{}'::jsonb;
  v_since timestamptz;
  v_key text;
begin
  if not exists (select 1 from public.admins where user_id = (select auth.uid())) then
    raise exception 'not_admin';
  end if;

  foreach v_key in array array['month', 'all'] loop
    v_since := case v_key when 'month' then v_month else '-infinity'::timestamptz end;
    v_totals := v_totals || jsonb_build_object(v_key, jsonb_build_object(
      'payments',       (select count(*) from public.collect_payments
                         where status in ('paid', 'recorded') and paid_at >= v_since),
      'paidInMinor',    (select coalesce(sum(total_minor), 0) from public.collect_payments
                         where status in ('paid', 'recorded') and paid_at >= v_since),
      'circleMinor',    (select coalesce(sum(circle_minor), 0) from public.collect_payments
                         where status in ('paid', 'recorded') and paid_at >= v_since),
      'organizerMinor', (select coalesce(sum(amount_minor), 0) from public.collect_payments
                         where status in ('paid', 'recorded') and paid_at >= v_since),
      'proPayments',    (select count(*) from public.pro_payments where status = 'paid' and paid_at >= v_since),
      'proMinor',       (select coalesce(sum(amount_minor), 0) from public.pro_payments
                         where status = 'paid' and paid_at >= v_since),
      'signups',        (select count(*) from auth.users where created_at >= v_since),
      'circles',        (select count(*) from public.circles
                         where not deleted and not coalesce(sample, false)
                           and to_timestamp(created_at_ms / 1000.0) >= v_since),
      'textsSent',      (select count(*) from public.sms_messages m
                         where public.sms_counts(m) and created_at >= v_since),
      'textsFailed',    (select count(*) from public.sms_messages m
                         where not public.sms_counts(m) and created_at >= v_since)
    ));
  end loop;

  return jsonb_build_object(
    'now', now(),
    'settings', public.admin_settings_json(),
    'totals', v_totals,
    'activeCircles', (select count(*) from public.circles
                      where not deleted and not coalesce(sample, false) and status = 'active'),
    'attention', jsonb_build_object(
      -- Members who opened Paystack's page over an hour ago (in the last week) and didn't finish.
      'unfinished', coalesce((
        select jsonb_agg(public.admin_payment_json(x.cp) order by (x.cp).created_at desc)
        from (select cp from public.collect_payments cp
              where status = 'started' and created_at < now() - interval '1 hour'
                and created_at > now() - interval '7 days'
              order by cp.created_at desc limit 50) x), '[]'::jsonb),
      -- Paid, but the organizer's phone hasn't added it to their books after a day.
      'unrecorded', coalesce((
        select jsonb_agg(public.admin_payment_json(x.cp) order by (x.cp).paid_at)
        from (select cp from public.collect_payments cp
              where status = 'paid' and paid_at < now() - interval '1 day'
              order by cp.paid_at limit 50) x), '[]'::jsonb),
      'unconfirmedAccounts', coalesce((
        select jsonb_agg(jsonb_build_object(
          'email', u.email, 'kind', a.kind, 'bankName', a.bank_name, 'accountName', a.account_name,
          'updatedAt', a.updated_at, 'pending', a.pending is not null
        ) order by a.updated_at desc)
        from public.collect_accounts a left join auth.users u on u.id = a.owner_id
        where a.confirmed_at is null or a.pending is not null), '[]'::jsonb),
      'failedTexts', (select count(*) from public.sms_messages m
                      where not public.sms_counts(m) and created_at >= v_month),
      'proUnfinished', (select count(*) from public.pro_payments
                        where status = 'started' and created_at < now() - interval '1 hour'
                          and created_at > now() - interval '7 days')
    ),
    'recent', jsonb_build_object(
      'payments', coalesce((
        select jsonb_agg(public.admin_payment_json(x.cp) order by (x.cp).created_at desc)
        from (select cp from public.collect_payments cp where cp.status <> 'abandoned'
              order by cp.created_at desc limit 50) x), '[]'::jsonb),
      'pro', coalesce((
        select jsonb_agg(jsonb_build_object(
          'email', u.email, 'plan', p.plan, 'amountMinor', p.amount_minor, 'status', p.status,
          'createdAt', p.created_at, 'paidAt', p.paid_at
        ) order by p.created_at desc)
        from (select * from public.pro_payments order by created_at desc limit 50) p
        left join auth.users u on u.id = p.owner_id), '[]'::jsonb),
      'signups', coalesce((
        select jsonb_agg(jsonb_build_object(
          'email', u.email, 'createdAt', u.created_at,
          'circles', (select count(*) from public.circles c
                      where c.owner_id = u.id and not c.deleted and not coalesce(c.sample, false)),
          'pro', exists (select 1 from public.pro_access a where a.owner_id = u.id and a.paid_until > now())
        ) order by u.created_at desc)
        from (select id, email, created_at from auth.users order by created_at desc limit 50) u), '[]'::jsonb)
    ),
    'sms', jsonb_build_object(
      'topSenders', coalesce((
        select jsonb_agg(jsonb_build_object('email', t.email, 'sent', t.sent) order by t.sent desc)
        from (select u.email, count(*) as sent
              from public.sms_messages m left join auth.users u on u.id = m.owner_id
              where public.sms_counts(m) and m.created_at >= v_month
              group by u.email order by count(*) desc limit 10) t), '[]'::jsonb)
    )
  );
end;
$$;

-- One online payment as the back office shows it, with the organizer's email and the circle's name.
create or replace function public.admin_payment_json(p public.collect_payments)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reference', p.reference,
    'email', (select email from auth.users where id = p.owner_id),
    'circleName', (select name from public.circles where owner_id = p.owner_id and id = p.circle_id),
    'round', p.round,
    'amountMinor', p.amount_minor, 'circleMinor', p.circle_minor, 'totalMinor', p.total_minor,
    'status', p.status, 'createdAt', p.created_at, 'paidAt', p.paid_at
  );
$$;

-- Changes the settings given (any of the keys admin_settings_json returns, except paystackPercent and capMinor),
-- after checking every one. Logs old and new values. Returns the settings as they now are.
create or replace function public.admin_save_settings(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_change jsonb := '{}'::jsonb;
  v_key text;
  v_num numeric;
begin
  if not exists (select 1 from public.admins where user_id = (select auth.uid())) then
    raise exception 'not_admin';
  end if;
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'bad_setting';
  end if;

  -- Check everything first, so a bad value changes nothing.
  for v_key in select jsonb_object_keys(p) loop
    case v_key
      when 'collectEnabled', 'smsEnabled' then
        if jsonb_typeof(p -> v_key) <> 'boolean' then raise exception 'bad_setting:%', v_key; end if;
      when 'circlePercent' then
        if jsonb_typeof(p -> v_key) <> 'number' then raise exception 'bad_setting:%', v_key; end if;
        v_num := (p ->> v_key)::numeric;
        if v_num < 0 or v_num >= 20 then raise exception 'bad_setting:%', v_key; end if;
      when 'proMonthlyMinor', 'proYearlyMinor' then
        if jsonb_typeof(p -> v_key) <> 'number' then raise exception 'bad_setting:%', v_key; end if;
        v_num := (p ->> v_key)::numeric;
        if v_num <> trunc(v_num) or v_num <= 0 or v_num > 100000000 then raise exception 'bad_setting:%', v_key; end if;
      when 'smsMonthlyLimit' then
        if jsonb_typeof(p -> v_key) <> 'number' then raise exception 'bad_setting:%', v_key; end if;
        v_num := (p ->> v_key)::numeric;
        if v_num <> trunc(v_num) or v_num < 0 or v_num > 1000000 then raise exception 'bad_setting:%', v_key; end if;
      when 'smsCostMinor' then
        if jsonb_typeof(p -> v_key) = 'null' then null;
        elsif jsonb_typeof(p -> v_key) <> 'number' then raise exception 'bad_setting:%', v_key;
        else
          v_num := (p ->> v_key)::numeric;
          if v_num <> round(v_num, 2) or v_num < 0 or v_num > 100000 then raise exception 'bad_setting:%', v_key; end if;
        end if;
      else
        raise exception 'bad_setting:%', v_key;
    end case;
  end loop;

  v_before := public.admin_settings_json();

  if p ? 'collectEnabled'  then update public.collect_settings set enabled = (p ->> 'collectEnabled')::boolean where id; end if;
  if p ? 'circlePercent'   then update public.collect_settings set circle_percent = (p ->> 'circlePercent')::numeric where id; end if;
  if p ? 'proMonthlyMinor' then update public.pro_prices set amount_minor = (p ->> 'proMonthlyMinor')::integer where plan = 'monthly'; end if;
  if p ? 'proYearlyMinor'  then update public.pro_prices set amount_minor = (p ->> 'proYearlyMinor')::integer where plan = 'yearly'; end if;
  if p ? 'smsEnabled'      then update public.sms_settings set enabled = (p ->> 'smsEnabled')::boolean where id; end if;
  if p ? 'smsMonthlyLimit' then update public.sms_settings set monthly_limit = (p ->> 'smsMonthlyLimit')::integer where id; end if;
  if p ? 'smsCostMinor'    then update public.admin_settings set sms_cost_minor = (p ->> 'smsCostMinor')::numeric where id; end if;

  v_after := public.admin_settings_json();

  for v_key in select jsonb_object_keys(p) loop
    if v_before -> v_key is distinct from v_after -> v_key then
      v_change := v_change || jsonb_build_object(v_key, jsonb_build_object('from', v_before -> v_key, 'to', v_after -> v_key));
    end if;
  end loop;
  if v_change <> '{}'::jsonb then
    insert into public.admin_log (user_id, change) values ((select auth.uid()), v_change);
  end if;

  return v_after;
end;
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke execute on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
revoke execute on function public.admin_save_settings(jsonb) from public, anon;
grant execute on function public.admin_save_settings(jsonb) to authenticated;
-- Helpers: only reachable through the checked functions above.
revoke execute on function public.admin_settings_json() from public, anon, authenticated;
revoke execute on function public.admin_payment_json(public.collect_payments) from public, anon, authenticated;
