# Step 2 plan: accounts and cloud data

Status: **phase 2a built** (email sign-in, cloud copy and sync). Phases 2b and 2c not started.

### Where 2a differs from this plan

- **Sign-in is email + code for now**, not phone + SMS.
- **Receipt photos are a database table, not a storage bucket.** It lets photos sync exactly like every other row, with the same access rules. It fits about 3,000 photos on the free plan, and can move to a bucket later if that becomes tight.
- **No outbox list.** Each row keeps a fingerprint of how it was last synced, and anything that differs is sent. This covers every way data changes (undo, restore, the sample circle) without touching each action.
- **History is written by the app, and the server refuses to change or delete it.** Having the database write its own history lines as well is left for later.
- **`circle_access` and `share_links` come with 2b and 2c.** For now every row has an `owner_id`, and the rules allow only the owner.

## What changes for people

- **Organizers** can sign in. Their circles are then saved online as well as on the phone. A lost phone no longer means lost records, and a new phone picks everything up after sign-in.
- **Members** get a read-only link for their circle. It shows the current round, who has paid, and their own record. They can't change anything.
- **Without signing in, the app works exactly as it does today.** Signing in is optional and only adds things.
- The app still works offline. Changes made offline are sent when the phone is back online.

## The services

| Service | What it does for us | Why this one |
|---|---|---|
| **Supabase** | Database (Postgres), sign-in, photo storage, access rules | One service for all of these. Access rules live in the database itself, so a bug in the app can't show one organizer another organizer's circles. |
| **Vercel** | Hosts the web version and a few small server functions | The read-only member links, and later payment and bot webhooks, need a server address. Vercel gives one with no server to look after. |

Secret keys (the Supabase "service role" key, and later Paystack keys) live only in Vercel's server settings. They never go in a `VITE_` variable, because those are visible in the browser.

## Sign-in

- **Organizers sign in with their phone number and a one-time SMS code.** This matches how people already identify themselves with mobile money.
  - Each SMS costs money (Supabase sends it through a provider such as Twilio). An **email link** is free and could be offered as well.
- Members don't need an account to open a read-only link.

## Tables on the server

These mirror the phone's tables, so syncing is a copy and not a translation.

| Table | Holds | Notes |
|---|---|---|
| `circles` | Same fields as now, plus `owner_id` | |
| `members` | Same, including `phone` | Phone numbers are personal data: only the organizer sees them. |
| `payments` | Same, including `reference` and `has_photo` | |
| `payouts` | Same | |
| `events` | The change history | **Add-only.** The access rules allow adding rows and never changing or deleting them, not even for the owner. This is what makes the record trustworthy. |
| `circle_access` | Who can open a circle, and their role: `owner`, `helper` or `viewer` | `helper` (a co-organizer who can mark payments) comes in phase 2c. |
| `share_links` | A random token per circle, who made it, and when it was turned off | Turning a link off stops it working at once. |
| Photo storage | Receipt photos in a **private** bucket | Opened through short-lived links, never public addresses. |

Every row also gets `updated_at`, so the phone can ask "what changed since I last looked?".

## Who can see what

| | Owner | Helper (later) | Member link |
|---|---|---|---|
| Round, who paid, schedule | ✓ | ✓ | ✓ |
| Their own record | ✓ | ✓ | ✓ (their own only) |
| Phone numbers | ✓ | ✓ | ✗ |
| Receipt photos and references | ✓ | ✓ | ✗ |
| History | ✓ | ✓ | ✓ (without phone numbers) |
| Mark paid, pay out | ✓ | Mark paid only | ✗ |
| Edit or delete the circle | ✓ | ✗ | ✗ |

The member link doesn't touch the database directly. A Vercel function checks the token and returns a cut-down copy of the circle, so private fields can't leak through it.

## How the phone syncs

1. **The phone's database (Dexie) stays what the screens read from.** Screens don't wait for the network, so the app stays fast and works offline.
2. Every change the app saves also goes into a local **outbox** list, in the same transaction.
3. When online, the app sends the outbox to Supabase, oldest first, and clears each item once the server confirms it.
4. It then fetches anything changed on the server since the last sync (from another phone, or a helper) and saves it locally. The screens update on their own, as they do today.
5. **Clashes:**
   - Payments use fixed ids (circle + round + member), so sending one twice is harmless.
   - History is add-only, so two phones can never clash on it.
   - For anything else, the most recent change wins. That's acceptable while one organizer owns a circle. Phase 2c (helpers) is limited to marking payments to keep it that way.
6. **First sign-in:** circles already on the phone are uploaded. The existing JSON backup format is reused to upload them.

The server's history is written by the database itself, not only by the app. A change can't reach the server without its history line.

## Phases (each one can ship on its own)

| Phase | What ships | Main work |
|---|---|---|
| **2a: Sign-in and cloud copy** | Sign in, sync, restore on a new phone | Supabase project, tables, access rules, outbox and sync, Sign in screen in Settings |
| **2b: Member links** | "Share link" in the ⋯ menu; a web page members open | Vercel project, the link function, a small read-only page |
| **2c: Helpers** | Invite a co-organizer who can mark payments | Invite flow, the `helper` role, rules for it |

## Later, building on this

- **Automatic reminders.** A scheduled Vercel function sends SMS, or WhatsApp through the official WhatsApp Business API, the day before a collection.
  - The WhatsApp Business API needs approved message templates, and Meta charges per conversation.
  - SMS is simpler to start with.
- **Paying through Paystack.** A member pays a Paystack link and Paystack notifies our server. The payment is then marked paid automatically, with Paystack's reference saved as proof. This uses the proof fields added in step 1. RevenueCat stays only for the organizer's Pro subscription.
- **The bot proposes, the organizer confirms.**
  - A bot (for example, reading mobile money SMS forwarded to it) can only create **suggested** payments. They show up in the app as "Kofi paid? Confirm".
  - Nothing counts until the organizer taps confirm, and the history records who confirmed.

## Decisions I need from you before building

1. **Sign-in method:** phone + SMS code (costs per SMS), email link (free), or both?
2. **Start with phase 2a only?** (Recommended. It's the base for everything else.)
3. **Accounts:** you'll need to create the Supabase and Vercel accounts yourself. I can't create accounts for you.
   - Check current pricing. Supabase's free plan pauses projects that sit unused. Vercel's free plan is for non-commercial use, so a paid app needs Vercel Pro.
4. **Privacy:** storing members' names and phone numbers online makes you responsible for that data. In Ghana this falls under the Data Protection Act. Worth a short privacy notice before launch.

## What stays the same

- Local-only use, the free limit, Pro through RevenueCat, the JSON backup and the spreadsheet export.
- The screens. Sign-in adds one row in Settings and a sync status line. Phase 2b adds "Share link" to the ⋯ menu.
