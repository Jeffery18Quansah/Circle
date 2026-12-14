-- Phase 2b: read-only member links.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
--
-- An organizer makes a link for a circle. Anyone with the link can see a trimmed, read-only view of that
-- circle through get_shared_circle(). The tables themselves stay closed: members never read them directly.

create table public.share_links (
  -- 32 random hex characters (122 bits), so links can't be guessed.
  token      text primary key default replace(gen_random_uuid()::text, '-', ''),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  circle_id  text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz                     -- set when the link is turned off; rows are never deleted
);

-- At most one working link per circle.
create unique index share_links_one_active on public.share_links (owner_id, circle_id) where revoked_at is null;

alter table public.share_links enable row level security;

create policy "Read own links" on public.share_links for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Add own links" on public.share_links for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "Turn off own links" on public.share_links for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Organizers can read and add links, and change only revoked_at (turn a link off).
grant select, insert on public.share_links to authenticated;
grant update (revoked_at) on public.share_links to authenticated;

-- Makes a new link for a circle, turning off any older one in the same step. Returns the token.
-- Runs as the signed-in organizer, so the access rules above still apply.
create or replace function public.create_share_link(p_circle_id text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_token text;
begin
  if not exists (
    select 1 from public.circles
    where owner_id = (select auth.uid()) and id = p_circle_id and not deleted
  ) then
    raise exception 'circle_not_synced';
  end if;

  update public.share_links
     set revoked_at = now()
   where owner_id = (select auth.uid()) and circle_id = p_circle_id and revoked_at is null;

  insert into public.share_links (circle_id) values (p_circle_id) returning token into v_token;
  return v_token;
end;
$$;

revoke execute on function public.create_share_link(text) from public, anon;
grant execute on function public.create_share_link(text) to authenticated;

-- What a member sees. Returns null for a wrong or turned-off link, or a deleted circle.
-- Runs with the database's own rights (security definer) because members aren't signed in,
-- so it is careful to return only safe fields: no phone numbers, photos, payment references,
-- proof lines from the history, or anything about the organizer.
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
      'startDate', c.start_date, 'color', c.color, 'currentRound', c.current_round, 'status', c.status
    ),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'position', m.position, 'joinedRound', m.joined_round, 'leftRound', m.left_round
      ) order by m.position)
      from public.members m
      where m.owner_id = l.owner_id and m.circle_id = c.id and not m.deleted
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'round', p.round, 'memberId', p.member_id, 'paidAt', p.paid_at_ms, 'amount', p.amount
      ))
      from public.payments p
      where p.owner_id = l.owner_id and p.circle_id = c.id and not p.deleted
    ), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'round', o.round, 'memberId', o.member_id, 'amount', o.amount, 'paidAt', o.paid_at_ms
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
