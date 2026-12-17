-- Run once in Supabase after 0010: SQL Editor > New query > paste this file > Run.
-- 1. An automatic text no longer follows one sent by hand (or another automatic one) within the hour.
-- 2. Texts with no clear answer from Africa's Talking may have gone out and been charged,
--    so they count towards the monthly limit and the one-hour wait, for both kinds of text.

-- Texts that went out, or may have.
create or replace function public.sms_counts(m public.sms_messages)
returns boolean
language sql
immutable
set search_path = ''
as $$ select m.status <> 'failed' or coalesce(m.detail, '') like 'No clear answer%' $$;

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
    or exists (select 1 from public.sms_messages m
               where m.owner_id = p_owner and m.circle_id = p_circle_id and m.member_id = p_member_id
                 and public.sms_counts(m) and m.created_at > now() - interval '1 hour')
    or (select count(*) from public.sms_messages m
        where m.owner_id = p_owner and public.sms_counts(m) and m.created_at >= date_trunc('month', now())) >= v_limit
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

create or replace function public.claim_manual_sms(p_owner uuid, p_circle_id text, p_member_id text, p_round integer)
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
  if exists (select 1 from public.sms_messages m
             where m.owner_id = p_owner and m.circle_id = p_circle_id and m.member_id = p_member_id
               and public.sms_counts(m) and m.created_at > now() - interval '1 hour') then
    return jsonb_build_object('reason', 'too_soon');
  end if;
  if (select count(*) from public.sms_messages m
      where m.owner_id = p_owner and public.sms_counts(m) and m.created_at >= date_trunc('month', now())) >= v_limit then
    return jsonb_build_object('reason', 'limit');
  end if;

  insert into public.sms_messages (owner_id, circle_id, member_id, round, kind)
  values (p_owner, p_circle_id, p_member_id, p_round, 'manual')
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

revoke execute on function public.sms_counts(public.sms_messages) from public, anon, authenticated;
grant execute on function public.sms_counts(public.sms_messages) to service_role;
revoke execute on function public.claim_sms(uuid, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.claim_sms(uuid, text, text, integer, text) to service_role;
revoke execute on function public.claim_manual_sms(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_manual_sms(uuid, text, text, integer) to service_role;
