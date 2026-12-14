# Circle

A local-first app for running rotating savings groups (susu, tontine, chit fund, tanda).
Built with React, Vite, Tailwind CSS v4, Motion, Dexie (IndexedDB) and Capacitor.

## Run it in the browser

```bash
npm install
npm run dev
```

## Run it on a phone

```bash
npx cap add android        # first time only (needs Android Studio)
npx cap add ios            # first time only (needs a Mac with Xcode)
npm run cap:sync           # build the web app and copy it into the native projects
npx cap open android       # or: npx cap open ios
```

Run `npm run cap:sync` after every change you want to see on the device.
Change `appId` in `capacitor.config.ts` before publishing.

## Where things are

| Path | What it does |
|---|---|
| `src/lib/db.ts` | The data model: circles, members, payments, payouts, history (`events`) and receipt photos |
| `src/lib/circle.ts` | Round dates, money formatting, actions (each one adds a history line), proof of payment, phone numbers for WhatsApp, message text |
| `src/lib/native.ts` | Haptics, share sheet, file saving, Android back button, local notifications (with web fallbacks) |
| `src/lib/backup.ts` | Backup file: create, check and restore (history and photos included) |
| `src/lib/cloud.ts` | Supabase connection and email-code sign-in |
| `src/lib/share-links.ts` | Make, read and turn off member links |
| `src/view/`, `view.html` | The read-only member page |
| `src/lib/rounds.ts` | Date, money and round helpers with no database code (shared by both pages) |
| `src/lib/sync.ts` | Keeps the phone and the cloud copy in step |
| `supabase/migrations/` | Database tables and access rules, run once in Supabase |
| `src/lib/export.ts` | Spreadsheet (CSV) export of one circle |
| `src/lib/photo.ts` | Shrinks receipt photos before saving |
| `src/lib/pro.ts` | Free limit and Pro, through RevenueCat |
| `src/components/Ring.tsx` | The ring of member beads |
| `src/components/WhatsAppButton.tsx` | One-tap WhatsApp reminder to one person |
| `public/circle-*.svg` | Logo files. The in-app logo is the `Logo` component in `src/components/ui.tsx` |
| `src/screens/` | Tabs: Home, Unpaid, Settings. Others: New circle, Circle detail (+ its sheets), Edit circle, Paywall, Backup |
| `src/components/TabBar.tsx` | Bottom tab bar and the layout for the three main screens |
| `src/lib/nav.ts` | Back button helper |
| `src/index.css` | Design tokens: colors and fonts |

## Charging money

Pro is sold through RevenueCat (`src/lib/pro.ts`). To switch it on:

1. In Google Play Console / App Store Connect, create a monthly and a yearly subscription.
2. In RevenueCat, add both apps, create an entitlement called `pro`, attach both products,
   and make an offering (set as current) with a **monthly** and an **annual** package.
3. Copy `.env.example` to `.env.local` and paste the public SDK keys from RevenueCat.
4. Run `npm run cap:sync` and test on a phone with a store test account.

Without keys (or in the browser) the app runs in test mode: in `npm run dev`, "Start Pro" just
switches Pro on locally. A production web build can't buy Pro.

## Accounts and the cloud copy (Supabase)

Signing in is optional. A signed-in organizer's circles are copied to Supabase and come back on a new phone.
The phone's own database stays what the screens read, so the app works offline (`src/lib/sync.ts`).

To switch it on:

1. In Supabase, create a project. Open **SQL Editor** and run each file in `supabase/migrations/`, in order (`0001`, `0002`, `0003`, `0004`).
   An existing project needs `0004_flexible_payments.sql` before people get an app version with flexible payments.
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

## Member links (read-only page for members)

From a circle's ⋯ menu, **Member link** makes a link members can open in any browser. They see the round,
who has paid, the schedule, what's owed and the history, but never phone numbers, photos or payment references.
The database builds that trimmed view (`get_shared_circle` in `supabase/migrations/0003_member_links.sql`);
the page itself is `view.html` + `src/view/`, a separate small page from the organizer app.

To switch it on:

1. Run `supabase/migrations/0003_member_links.sql` in Supabase's SQL Editor.
2. Put the project on GitHub, then in Vercel: **Add New > Project > Import** the repository.
   Vercel detects Vite. Under **Environment Variables** add `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_SHARE_BASE_URL` (the site's address, e.g. `https://circle-xyz.vercel.app`).
3. Put the same `VITE_SHARE_BASE_URL` in `.env.local` and restart `npm run dev`.

For testing on this computer only, `VITE_SHARE_BASE_URL=http://localhost:5173` works: `npm run dev` serves `/v/<token>` too.
`vercel.json` sends `/v/<token>` to the member page on Vercel.
