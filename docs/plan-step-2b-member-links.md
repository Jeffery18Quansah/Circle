# Phase 2b plan: read-only member links

Status: **built**, not yet deployed. Decisions taken: free, full names, history shown, deploy from GitHub.
One detail changed while building: tokens are 32 random hex characters (122 bits) instead of 22.

## What people will see

**The organizer**, in a circle's ⋯ menu, taps **Member link**:

- The first time, the app makes a link such as `https://circle-xyz.vercel.app/v/Q3k9xP2m…`.
- The sheet then offers **Copy link**, **Send on WhatsApp** and **Turn off link**.
- Turning a link off stops it at once. Making a new link gives a different address, so the old one never works again.
- This needs the organizer to be signed in and online. If they aren't, the sheet says so and offers **Sign in**.

**A member** opens the link in any browser. No app or account is needed. They see a read-only page:

- The circle's name, the amount each person pays, and how often.
- This round: round N of M, the pot, who collects it, the due date, and who has paid or not.
- The schedule: who collects when, and who has already collected.
- "Still owed" from earlier rounds.
- The history: every change, newest first, so anyone can check nothing was quietly altered. It leaves out proof lines, because those contain payment references.
- "Updated 5 min ago", which is when the organizer's phone last synced.
- **Tapping a name** shows that person's own record: what they paid, what they owe, and when they collect.

**Never shown on the member page:** phone numbers, receipt photos, payment references and the organizer's email.

### The member page's states

| State | What shows |
|---|---|
| Loading | A light skeleton of the page |
| Link turned off, wrong or circle deleted | "This link isn't active. Ask your organizer for a new one." |
| Network error | "Couldn't load. Check your connection." and a **Try again** button |
| Circle complete | "Complete: everyone has collected" and the full schedule |
| Normal | Everything listed above |

## How it works

### Change from the earlier plan: no Vercel server function

The step-2 plan had a Vercel function holding Supabase's secret key. A simpler and safer way does the same job: **a database function**.

- It's called `get_shared_circle(token)`, and anyone may call it with just the public key.
- Inside the database, it checks that the link exists, is still on and its circle isn't deleted.
- It then returns **only** the safe fields, already trimmed.

Why this is better:

- **No secret key exists anywhere** outside Supabase, so there's nothing to leak.
- The access rules from phase 2a stay exactly as they are. Members can't read any table directly.
- There's one less moving part to deploy and watch.

**Vercel's job shrinks to hosting the member page**, which is plain files with no server code. Webhooks (Paystack, the bot) will still need Vercel functions later.

### Database (one new SQL file, `0003_member_links.sql`)

**Table `share_links`:**

| Column | Notes |
|---|---|
| `token` | Primary key. 22 random characters (128 bits), made by the database, so links can't be guessed. |
| `owner_id` | The organizer. Rules: only the owner can see, make or turn off their links. |
| `circle_id` | The circle the link opens. |
| `created_at` | When the link was made. |
| `revoked_at` | Empty while the link is on; set when it's turned off. Rows are never deleted. |

- There's at most **one active link per circle**, enforced by the database. Making a new link turns the old one off in the same step.
- **`get_shared_circle(token)`** returns one JSON object: circle, members (name, position, joined and left round only), payments (who, which round, paid date, amount), payouts, history without proof lines, and the last sync time.
  - It runs with the database's own rights but only ever reads one circle, through a valid link.
  - Only this function is opened to the public. The tables are not.

### The member page

- It's a **separate small page** in the same project (`view.html`), not the full organizer app.
  - Members don't download the organizer app's database code, purchase code or offline storage.
  - It reuses the ring, colours and fonts, so it looks like Circle.
- **Address:** `/v/<token>`. A one-line Vercel setting sends every `/v/...` address to `view.html`.
- It calls `get_shared_circle` with the public key and shows the states above.

### The organizer app

- **⋯ menu:** add **Member link**, which opens a sheet that makes, shows, copies, shares and turns off the link.
- **New setting:** `VITE_SHARE_BASE_URL` in `.env.local`, the site address that links start with, such as `https://circle-xyz.vercel.app`.
- **Shared share text:** the existing "Share update" and reminder messages get the link added at the end when one is active, e.g. "See who's paid: https://…".

### Vercel setup (you do this once; I'll give exact steps)

1. Put the project on GitHub and import it in Vercel. Or use the Vercel command-line tool, which needs no GitHub, but deploys are then by hand.
2. Build command `npm run build`, output folder `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel's settings. These are the public values, the same as `.env.local`.

**Deploying is an outward-facing step, so I'll ask before each deploy.**

## Files

| File | Change |
|---|---|
| `supabase/migrations/0003_member_links.sql` | New: `share_links`, its rules, `get_shared_circle` |
| `src/lib/share-links.ts` | New: make, read and turn off a link (organizer side) |
| `src/screens/CircleSheets.tsx` | New: `MemberLinkSheet` |
| `src/screens/CircleDetail.tsx` | ⋯ menu item; the link added to shared messages |
| `view.html`, `src/view/` | New: the member page and its parts |
| `vite.config.ts` | Build both pages |
| `vercel.json` | New: send `/v/*` to `view.html` |
| `.env.example`, `src/vite-env.d.ts`, `README.md` | `VITE_SHARE_BASE_URL` and setup steps |

## How it will be checked

- **The database, with the public key only:**
  - A valid token returns the circle without phones, photos or references.
  - A turned-off or made-up token returns nothing.
  - The tables still refuse direct reads.
- **Build and type check.**
- **Browser:** make a link, open it in a private window, mark someone paid on the organizer side, and see it on the member page after sync. Then turn the link off and see the "isn't active" message.
- **Phone:** sharing the link through WhatsApp.

## Decisions I need from you

1. **Free or Pro?**
   - I recommend **free**. Transparency builds trust, and members seeing a polished page is good advertising.
   - Pro could keep extras such as per-member statements.
2. **Names on the member page:** full names (as entered) or first names only? I recommend full names, because members know each other and first names can clash.
3. **History on the member page:** show it (recommended, it's the anti-cheating feature) or hide it?
4. **GitHub or no GitHub:** connect the project to GitHub so Vercel deploys on every push (recommended), or deploy by hand with the Vercel command-line tool?

## Not in 2b

- **Per-member private links**, where each person sees only their own record. Possible later. For now everyone in the circle sees the circle's board, which matches today's WhatsApp group updates.
- **Members marking themselves paid.** That's the "member proposes, organizer confirms" idea, a later phase.
- **Co-organizers (2c).**
