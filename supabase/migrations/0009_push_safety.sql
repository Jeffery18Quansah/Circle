-- Push notifications, part 2: safe device registration, organizer time zones, and the server-side triggers.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run. Then set the functions address once:
--   update public.push_runner set functions_url = 'https://YOUR_PROJECT_REF.supabase.co/functions/v1';
-- Until that's set, the daily job and the "I've paid" trigger do nothing.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Where the push functions live. Kept in the database so this file works for any project.
alter table public.push_runner add column if not exists functions_url text;

-- The organizer's time zone (e.g. 'Africa/Accra'), so "due today" means their today, not the server's.
alter table public.push_preferences add column if not exists timezone text
  check (timezone is null or char_length(timezone) between 1 and 64);

-- A phone belongs to one account at a time. Registering it here takes it away from any other account,
-- so a shared or handed-down phone never shows the previous organizer's notifications.
create or replace function public.register_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
begin
  if v_owner is null then
    raise exception 'not_signed_in';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'bad_subscription';
  end if;

  delete from public.push_subscriptions where endpoint = p_endpoint and owner_id <> v_owner;

  insert into public.push_subscriptions (owner_id, endpoint, p256dh, auth)
  values (v_owner, p_endpoint, p_p256dh, p_auth)
  on conflict (owner_id, endpoint)
  do update set p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
end;
$$;

revoke execute on function public.register_push_subscription(text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text) to authenticated;

-- Sends "I've paid" reports to push-report as soon as they arrive. Runs inside report_payment's insert;
-- pg_net queues the request, so a slow or failing function never blocks the member.
create or replace function public.trigger_push_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.push_runner;
begin
  select * into r from public.push_runner limit 1;
  if r.functions_url is not null then
    perform net.http_post(
      url := r.functions_url || '/push-report',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-run-token', r.token),
      body := jsonb_build_object('record', to_jsonb(new)),
      timeout_milliseconds := 10000
    );
  end if;
  return new;
end;
$$;

revoke execute on function public.trigger_push_report() from public, anon, authenticated;

drop trigger if exists payment_reports_push_webhook on public.payment_reports;
create trigger payment_reports_push_webhook
  after insert on public.payment_reports
  for each row execute function public.trigger_push_report();

-- Daily reminders at 08:00 UTC (08:00 in Ghana). Running it twice the same day sends nothing twice.
do $$ begin perform cron.unschedule('push-reminders'); exception when others then null; end $$;
select cron.schedule('push-reminders', '0 8 * * *', $job$
  select net.http_post(
    url := r.functions_url || '/push-send',
    headers := jsonb_build_object('x-run-token', r.token),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  from public.push_runner r
  where r.functions_url is not null;
$job$);
