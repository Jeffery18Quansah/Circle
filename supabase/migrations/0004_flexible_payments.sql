-- Flexible payments: part payments, late fines, two-slot and shared-slot members, and the organizer's cut.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
-- Run it BEFORE people use an app version with this change: the app sends these columns when it syncs.
--
-- Every new column can be empty, and empty means what the app did before:
-- no fee, one turn at `position`, no fine. `payments.amount` now holds what has been paid so far for the round.

alter table public.circles  add column if not exists fee_type  text check (fee_type in ('fixed', 'percent'));
alter table public.circles  add column if not exists fee_value numeric;
alter table public.members  add column if not exists turns     integer[];
alter table public.payments add column if not exists fine      numeric;
alter table public.payments add column if not exists fine_note text;
alter table public.payouts  add column if not exists fee       numeric;

-- The member page, now with turns, fines and fees. Same rules as 0003: only safe fields.
-- The fine's reason (fine_note) stays private; the amount is part of what someone owes, so members see it.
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
    -- When the organizer's phone last sent a change for this circle.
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
