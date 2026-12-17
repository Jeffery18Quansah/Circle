-- Members report their own payments from the member link, and circles get a reminder language.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
-- Run it BEFORE people use an app version with this change: the app sends the language column when it syncs.

alter table public.circles add column if not exists language text check (language in ('en', 'tw', 'gaa', 'ee', 'pcm'));

-- "I've paid" from the member page. A report never changes the books by itself:
-- the organizer confirms it in the app, which records the payment, or dismisses it.
create table public.payment_reports (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  circle_id  text not null,
  member_id  text not null,
  round      integer not null,
  amount     numeric not null check (amount > 0),
  reference  text check (char_length(reference) <= 60),
  status     text not null default 'pending' check (status in ('pending', 'confirmed', 'dismissed')),
  created_at timestamptz not null default now()
);

-- One open report per person per round, so tapping twice (or a prank) can't pile up.
create unique index payment_reports_one_open on public.payment_reports (owner_id, circle_id, member_id, round)
  where status = 'pending';
create index payment_reports_recent on public.payment_reports (owner_id, circle_id, created_at);

alter table public.payment_reports enable row level security;

create policy "Read own reports" on public.payment_reports for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Answer own reports" on public.payment_reports for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Organizers can read reports and change only their status. Members never touch the table directly.
grant select on public.payment_reports to authenticated;
grant update (status) on public.payment_reports to authenticated;

-- Called from the member page with the link's token. Members aren't signed in, so this runs with the
-- database's own rights and checks everything itself.
create or replace function public.report_payment(
  p_token text, p_member_id text, p_round integer, p_amount numeric, p_reference text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.share_links;
  c public.circles;
begin
  select * into l from public.share_links where token = p_token and revoked_at is null;
  if not found then
    raise exception 'link_inactive';
  end if;

  select * into c from public.circles where owner_id = l.owner_id and id = l.circle_id and not deleted;
  if not found then
    raise exception 'link_inactive';
  end if;

  -- Only this round or an earlier one, and only someone who was in the circle then.
  if p_round is null or p_round < 0 or p_round > c.current_round
     or (p_round = c.current_round and c.status = 'complete')
     or not exists (
       select 1 from public.members m
       where m.owner_id = l.owner_id and m.circle_id = c.id and m.id = p_member_id and not m.deleted
         and coalesce(m.joined_round, 0) <= p_round and (m.left_round is null or p_round < m.left_round)
     ) then
    raise exception 'not_allowed';
  end if;

  -- Nobody pays more than a full pot in one go; anything bigger is a typo.
  if p_amount is null or p_amount <= 0 or p_amount > c.amount * 100 then
    raise exception 'bad_amount';
  end if;

  if (select count(*) from public.payment_reports r
      where r.owner_id = l.owner_id and r.circle_id = c.id and r.created_at > now() - interval '1 day') >= 100 then
    raise exception 'too_many';
  end if;

  insert into public.payment_reports (owner_id, circle_id, member_id, round, amount, reference)
  values (l.owner_id, c.id, p_member_id, p_round, round(p_amount, 2), nullif(left(trim(p_reference), 60), ''));
exception
  when unique_violation then
    raise exception 'already_reported';
end;
$$;

revoke execute on function public.report_payment(text, text, integer, numeric, text) from public;
grant execute on function public.report_payment(text, text, integer, numeric, text) to anon, authenticated;

-- The member page, now with the reports still waiting. Otherwise the same as in 0004.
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
    -- Payments members have reported that the organizer hasn't looked at yet. References stay private.
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object('round', r.round, 'memberId', r.member_id, 'amount', r.amount))
      from public.payment_reports r
      where r.owner_id = l.owner_id and r.circle_id = c.id and r.status = 'pending'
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
