-- Phase 2a, part 2: let signed-in users reach the tables at all.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
--
-- Newer Supabase projects don't grant table access automatically. These grants open the door;
-- the access rules in 0001 still decide which rows each account sees (only its own).
-- No delete for anyone: rows are only ever marked deleted. History can't even be updated.

grant select, insert, update on public.circles  to authenticated;
grant select, insert, update on public.members  to authenticated;
grant select, insert, update on public.payments to authenticated;
grant select, insert, update on public.payouts  to authenticated;
grant select, insert, update on public.photos   to authenticated;
grant select, insert         on public.events   to authenticated;
