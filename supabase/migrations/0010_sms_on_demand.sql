-- "Send SMS" in the app: a reminder the organizer sends right now, through supabase/functions/sms-remind.
-- Run once in Supabase after 0007: SQL Editor > New query > paste this file > Run.
-- It shares the monthly limit and the on/off switch (sms_settings) with automatic texts, and also needs Pro.

alter table public.sms_messages drop constraint sms_messages_kind_check;
alter table public.sms_messages add constraint sms_messages_kind_check check (kind in ('before', 'late', 'manual'));

-- Automatic reminders still go out once each. Ones sent by hand can be repeated.
alter table public.sms_messages drop constraint sms_messages_owner_id_circle_id_member_id_round_kind_key;
create unique index sms_messages_automatic_once on public.sms_messages (owner_id, circle_id, member_id, round, kind)
  where kind <> 'manual';

-- Reserves one text before it's sent. Returns {"id": 12}, or {"reason": "..."} when it must not go out.
create function public.claim_manual_sms(p_owner uuid, p_circle_id text, p_member_id text, p_round integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_id bigint;
begin
  -- The same lock as claim_sms, so the two together can't slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 0));

  select monthly_limit into v_limit from public.sms_settings where enabled;
  if not found then
    return jsonb_build_object('reason', 'off');
  end if;
  if not exists (select 1 from public.pro_access where owner_id = p_owner and paid_until > now()) then
    return jsonb_build_object('reason', 'need_pro');
  end if;
  -- A double tap, or a text that just went out by itself, shouldn't reach someone twice.
  -- 'No clear answer' (see africastalking.ts) may have gone out, so it counts here too.
  if exists (select 1 from public.sms_messages
             where owner_id = p_owner and circle_id = p_circle_id and member_id = p_member_id
               and (status <> 'failed' or detail like 'No clear answer%') and created_at > now() - interval '1 hour') then
    return jsonb_build_object('reason', 'too_soon');
  end if;
  if (select count(*) from public.sms_messages
      where owner_id = p_owner and status <> 'failed' and created_at >= date_trunc('month', now())) >= v_limit then
    return jsonb_build_object('reason', 'limit');
  end if;

  insert into public.sms_messages (owner_id, circle_id, member_id, round, kind)
  values (p_owner, p_circle_id, p_member_id, p_round, 'manual')
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

revoke execute on function public.claim_manual_sms(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_manual_sms(uuid, text, text, integer) to service_role;
