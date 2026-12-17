# Circle

A local-first app for running rotating savings groups (susu, tontine, chit fund, tanda).
Built with React, Vite, Tailwind CSS v4, Motion and Dexie (IndexedDB).
It ships as a web app: people install it from the browser, and it opens without a connection.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # money, reminders and payment-signature tests
```

Offline use and the install button only work in a real build: `npm run build`, then `npm run preview`.

## Where things are

| Path | What it does |
|---|---|
| `src/lib/db.ts` | The data model: circles, members, payments, payouts, history (`events`) and receipt photos |
| `src/lib/circle.ts` | Round dates, money formatting, actions (each one adds a history line), proof of payment, phone numbers for WhatsApp, message text |
| `src/lib/device.ts` | Vibration, share sheet, file saving, Android back button |
| `src/lib/install.ts`, `src/components/UpdateBanner.tsx` | Installing to the home screen, offline use and new versions |
| `src/lib/ledger.ts` | Who owes what: shares, part payments, fines, the organizer's cut |
| `src/lib/messages.ts` | Reminder wording in each language |
| `src/lib/reports.ts` | Payments members report from their link, waiting for the organizer |
| `src/lib/backup.ts` | Backup file: create, check and restore (history and photos included) |
| `src/lib/cloud.ts` | Supabase connection and email-code sign-in |
| `src/lib/share-links.ts` | Make, find and turn off member links |
| `src/view/`, `view.html` | The member page |
| `src/lib/rounds.ts` | Date, money and round helpers with no database code (shared by both pages) |
| `src/lib/sync.ts` | Keeps the phone and the cloud copy in step |
| `supabase/migrations/` | Database tables and access rules, run once in Supabase |
| `src/lib/export.ts` | Spreadsheet (CSV) export of one circle |
| `src/lib/photo.ts` | Shrinks receipt photos before saving |
| `src/lib/pro.ts` | Free limit and Pro |
| `src/lib/sms.ts` | SMS reminders: who gets an automatic one today, and the wording. Run `npm run build:functions` after changing it |
| `src/lib/auto-sms.ts` | Turning automatic texts on for a circle |
| `supabase/functions/` | Server code for Paystack payments and automatic texts |
| `src/components/Ring.tsx` | The ring of member beads |
| `src/components/RemindButton.tsx` | Reminds one person by SMS or WhatsApp, or asks who to remind |
| `src/components/SwipeRow.tsx` | Cards that swipe left for quick actions, and the hint about it |
| `src/lib/sheet-drag.ts` | Dragging a bottom sheet down to close it |
| `public/circle-*.svg` | Logo files. The in-app logo is the `Logo` component in `src/components/ui.tsx` |
| `src/screens/` | Tabs: Home, Unpaid, Settings. Others: New circle, Circle detail (+ its sheets), Edit circle, Paywall, Backup |
| `src/components/TabBar.tsx` | Bottom tab bar and the layout for the three main screens |
| `src/lib/nav.ts` | Back button helper |
| `src/index.css` | Design tokens: colors and fonts |

## Accounts and the cloud copy (Supabase)

Signing in is optional. A signed-in organizer's circles are copied to Supabase and come back on a new phone.
The phone's own database stays what the screens read, so the app works offline (`src/lib/sync.ts`).

To switch it on:

1. In Supabase, create a project. Open **SQL Editor** and run each file in `supabase/migrations/`, in order (`0001` to `0009`).
   An existing project needs any files it hasn't run yet **before** the new app version goes live, or syncing fails.
2. **Authentication > Sign In / Providers > Email**: keep Email on. Sign-in uses a code, not a link.
3. **Authentication > Emails > Templates**: in both **Magic Link** and **Confirm signup**, add the code to the
   message, e.g. `<p>Your Circle code: <strong>{{ .Token }}</strong></p>`.
4. Copy the **Project URL** and the **publishable** (or "anon") key from **Project Settings > API** into
   `.env.local` (see `.env.example`). Never use the secret / service_role key in the app.
5. Restart `npm run dev`. Settings now shows **Account**.

Supabase's built-in email sender only sends a few emails an hour, and only to your project team's addresses.
Before real users sign in, add your own email sender under **Authentication > Emails > SMTP Settings**
(for example Resend or Brevo).

Without the two values the app runs as before, with no Account option.

## Member links

From a circle's ⋯ menu, **Member link** makes a link members can open in any browser. They see the round,
who has paid, the schedule, what's owed and the history, but never phone numbers, photos or payment references.
They can also tap **I've paid**; the organizer sees it under **To confirm**, and nothing is recorded until they confirm.
The database builds that trimmed view and checks every report (`supabase/migrations/0005_member_reports.sql`);
the page itself is `view.html` + `src/view/`, a separate small page from the organizer app.

## Put it online (Vercel)

1. In Vercel: **Add New > Project > Import** the GitHub repository. Vercel detects Vite.
2. Under **Environment Variables** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then deploy.

`vercel.json` sends `/v/<token>` to the member page.

## Charging for Pro (Paystack)

One payment adds a month or a year of Pro, by mobile money or card. Nothing renews by itself, because mobile money
can't be charged again automatically. The site must be online first, and migration `0006` must have run.

1. Open a Paystack account. Its **test** keys work at once; live payments need business verification.
2. Put the server code on your Supabase project. The project ref is in the project's address.

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase functions deploy
   ```

3. In Supabase, under **Edge Functions > Secrets**, add `PAYSTACK_SECRET_KEY` (from Paystack: Settings >
   API Keys & Webhooks) and `SITE_URL` (the app's address, e.g. `https://circle-xyz.vercel.app`).
   Never put the Paystack secret key in `.env.local` or in a `VITE_` value.
4. In Paystack, set the **Webhook URL** to `https://YOUR_PROJECT_REF.supabase.co/functions/v1/paystack-webhook`.
   Test and live mode each have their own.
5. Make a test payment. When it works, swap the secret for the **live** key and set the live webhook.

Prices are in the `pro_prices` table, in pesewas (2000 = GH₵20). Change one in the SQL Editor:
`update public.pro_prices set amount_minor = 3000 where plan = 'monthly';`

Without Supabase, "Get Pro" in `npm run dev` just switches Pro on for 30 days, for testing.

## SMS reminders (Africa's Talking)

With Pro, **Remind > Send SMS** texts one person, or everyone who owes, straight away (`sms-remind`). The server writes
the text from the online copy, and won't text the same person twice within an hour. It shares the monthly limit with:

### Automatic SMS

Organizers with Pro can have Circle text people who still owe: once the day before collection (or on the day), and
once if they're late. Members with a waiting "I've paid" report aren't texted. Only Ghana mobile numbers get texts, each organizer has a
monthly limit, and the same reminder never goes out twice. Members' numbers are sent to Africa's Talking to do this.

1. Run migrations `0007`, `0010` and `0011`, then deploy the functions: `npx supabase functions deploy`.
2. In Supabase, under **Edge Functions > Secrets**, add:

   | Name | Testing | Live |
   |---|---|---|
   | `AT_USERNAME` | `sandbox` | your Africa's Talking app's username |
   | `AT_API_KEY` | the sandbox app's key | the live app's key |
   | `AT_SENDER_ID` | leave out | your approved sender name |

3. Start it every morning at 9:00 and again at 10:00 (Ghana time) in case the first run had a problem. In the SQL Editor:

   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net;

   select cron.schedule('sms-reminders', '0 9,10 * * *', $$
     select net.http_post(
       url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/sms-send',
       headers := jsonb_build_object('x-run-token', (select token from public.sms_runner)),
       body := '{}'::jsonb,
       timeout_milliseconds := 60000
     );
   $$);
   ```

4. Switch the feature on. Until then the app hides it and nothing is sent:
   `update public.sms_settings set enabled = true;`

To try it without waiting for the morning, run the `select net.http_post(...)` part by itself.
**Edge Functions > sms-send > Logs** shows how many texts went out, or what's wrong with the account.

- Stop every text at once: `update public.sms_settings set enabled = false;`
- Change the limit: `update public.sms_settings set monthly_limit = 200;`

## Background push notifications (Web Push)

Signed-in organizers can opt in under **Settings > Notifications** to receive background alerts for collection reminders (day before, day of, overdue), member "I've paid" reports, and payout-ready rounds — even when the app is closed. On iPhone, Circle must be added to the home screen first.

1. Run migrations `0008` and `0009` in Supabase SQL Editor. `0009` adds the daily 08:00 UTC job and the instant
   "I've paid" trigger, so there's no Database Webhook to set up (adding one as well would send every alert twice).
2. Generate a VAPID key pair once:
   ```bash
   npx web-push generate-vapid-keys
   ```
3. Add the **public** key to `.env.local` and Vercel Environment Variables as `VITE_VAPID_PUBLIC_KEY`.
4. Add secrets in Supabase under **Edge Functions > Secrets**:
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT` (optional, e.g. `mailto:you@yourdomain.com`)
5. Deploy the Edge Functions: `npx supabase functions deploy`.
6. Tell the database where the functions live. Until this is set, the job and trigger do nothing:
   ```sql
   update public.push_runner set functions_url = 'https://YOUR_PROJECT_REF.supabase.co/functions/v1';
   ```

A phone is linked to one account at a time: signing out unlinks it, and signing in elsewhere takes it over.
Reminders use each organizer's own time zone for "due today"; the job runs at 08:00 UTC (08:00 in Ghana).
Changing the VAPID keys disconnects every device, and organizers have to turn notifications on again.
