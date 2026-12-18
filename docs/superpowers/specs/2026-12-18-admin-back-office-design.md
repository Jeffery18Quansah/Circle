# Admin back office

## Why

Circle now earns money from members paying online (2% of each contribution) and from Pro, and spends
money on SMS. The owners need to see, without opening the Supabase dashboard, that money is coming in,
nothing is stuck, and SMS spend isn't running away, and to change the rates and switches that today
need an SQL `update`.

## Goals

- One page, `#/admin`, in the existing app. Linked from Settings only for admins.
- Totals for this month and all time: online payments (count, paid in, Circle's share), Pro income,
  sign-ups, circles, SMS sent / failed / estimated cost.
- **Needs attention**: checkouts started over an hour ago and not finished, online payments paid but not
  recorded by the organizer's phone after a day, payout accounts not confirmed, failed texts this month.
- Recent lists: last 50 online payments, Pro payments, sign-ups. Organizers shown by email.
- Settings an admin can change: online payments on/off and Circle's %, Pro prices, SMS on/off and the
  monthly limit, and the estimated cost of one text. Every change is logged with who made it and when.

## Non-goals

- Refunds, disputes, payouts: the Paystack dashboard does these.
- Editing anyone's circles, granting Pro by hand, impersonating users.
- Adding or removing admins from the page (done with SQL, rarely).

## Anti-goals

- Anyone who isn't an admin seeing a single number. Admin status is decided on the server.
- A typo in a setting breaking payments (all values are range-checked on the server).

## Approaches

1. **Security-definer SQL functions checking an `admins` table.** *Picked.* Same pattern the app already
   uses (`my_groups`, `set_collecting`), no new function to deploy, one round trip, and RLS stays as is.
2. An Edge Function with the service key checking an admin list. Works, but adds a deploy and a second
   place that holds the service key, for no gain.
3. Supabase dashboard / a BI tool. Rejected: the owners want it in the app, and it would need its own logins.

## The how

- Migration `0013_admin.sql`:
  - `admins (user_id)`: RLS on, no grants. Added with SQL.
  - `admin_settings (sms_cost_minor)`: one row, the estimated price of one text in pesewas (Africa's
    Talking's real price isn't stored per text).
  - `admin_log (user_id, at, change jsonb)`.
  - `is_admin()`: true/false for the signed-in person, for the Settings link only.
  - `admin_overview()`: everything the page shows, as one jsonb. Raises `not_admin` otherwise.
  - `admin_save_settings(p jsonb)`: changes only the keys given, checks ranges, logs old and new values.
    Raises `not_admin` otherwise.
  - Execute granted to `authenticated` only; the checks are inside.
- `src/lib/admin.ts`: the calls, types, and pure helpers (money formatting, validating the form), tested.
- `src/screens/Admin.tsx`: the page, in the app's style. Settings shows an "Admin" row when `is_admin()`.

## Calls made by the builder

- "Started over an hour ago" counts checkouts members walked away from; it's shown as "not finished",
  not as an error, and only the last 7 days are listed.
- Circle's share shown is `circle_minor` from paid or recorded payments. Paystack's fee comes out of
  the same `G − A`, so real net varies by a few pesewas; the page says "about".
- Sign-ups come from `auth.users`.
- Admins for launch: the user's account(s), added with SQL from the session once they say which emails.
