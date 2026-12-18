# Members pay in the app (Paystack subaccounts)

## Why

Organizers spend their time chasing contributions and checking MoMo messages against a list. Members
should be able to pay their contribution from the member link, by mobile money or card, and have it
recorded without anyone checking. Circle also earns from every payment, not only from Pro.

## Goals

- A member opens their member link, taps **Pay**, pays through Paystack, and is marked paid automatically.
- The money goes straight from Paystack to the organizer's own MoMo wallet or bank account. Circle never holds it.
- The organizer receives exactly the contribution. The member pays the fees on top.
- Circle earns **2% of the contribution, no cap**, on every payment.

## Non-goals

- Circle holding the pot, or paying out the collector (Paystack Transfers). That needs a licence; see the earlier discussion.
- Refunds and disputes in the app. The Paystack dashboard handles these.
- Recurring or automatic debits.
- Paying for several people, or several rounds, in one payment.

## Anti-goals: it has failed, even if it works, if

- A member is charged for something they don't owe, or twice for the same thing.
- Money goes to the wrong person because of a mistyped number.
- The amount can be changed from the browser.
- Members feel they have to pay this way. Paying MoMo directly and tapping "I've paid" must still work.

## Facts this rests on (Paystack docs and pricing page, read 18 Dec 2026)

- Ghana: 1.95% per local payment, MoMo or card. Payouts go to a bank account or MoMo wallet the next working day. MoMo payouts have no minimum.
- `POST /subaccount` takes `business_name`, `bank_code` (the docs' example says `settlement_bank`), `account_number` and `percentage_charge`, and returns `subaccount_code` and `account_name`.
- `GET /bank?currency=GHS&type=mobile_money` lists the MoMo networks; `type=ghipss` lists the banks.
- `POST /transaction/initialize` takes `subaccount` and `transaction_charge`, a flat amount for the main account in pesewas. Paystack's fee is taken from the main account by default (`bearer` = account).
- Paystack is not liable for payouts to a wrong account.
- **Not stated in the docs:** that a *subaccount* can be paid out to a MoMo wallet, and whether `/bank/resolve` works in Ghana. Step 1 of the build checks both in test mode.

## Approaches considered

1. **Members pay the organizer directly, and Circle only records it.** Already possible with "I've paid". Not automatic, and earns nothing.
2. **Paystack split payment to the organizer's subaccount.** *Picked.* Automatic, Circle never holds money, and Circle earns its cut.
3. **Circle collects everything and pays out with Transfers.** Rejected: Circle would hold funds, which brings licensing, identity checks and liability.

## The money, per payment

For a contribution `A` (in pesewas):

- Circle's share: `c = round(A × 2%)`
- What the member pays: `G = ceil((A + c) / (1 − 1.95%))`
- Sent to Paystack: `amount = G`, `subaccount = <organizer's>`, `transaction_charge = G − A`
- The subaccount gets exactly `A`. The main account gets `G − A`, pays Paystack's fee from it, and keeps about `c`.

So GH₵200 → member pays GH₵208.06: Circle GH₵4.00, Paystack GH₵4.06. The member sees the contribution and one line, "Fees GH₵8.06", which shows the breakdown when tapped.

Both rates live in a server table (`collect_settings`: `enabled`, `circle_percent` = 2, `paystack_percent` = 1.95, `cap_minor` = null) and are read on every payment, so they can change without a new version.

## How it works

### 1. Organizer turns it on

- In a circle's ⋯ menu: **Collect payments online**, marked **New**. It's **free for everyone** (the user's call: Circle earns its 2% on every payment instead). Only for circles in GH₵, since Paystack here pays out in Ghana.
- One payout account per organizer, used for all their circles. *(My call: simpler, and how people think about it.)* A circle can have collecting on or off.
- The organizer picks **Mobile money** (network, number) or **Bank** (bank, account number), from Paystack's lists.
- The new function `collect-setup` creates or updates the subaccount (`percentage_charge` 0, since each payment sets the charge), and returns the `account_name` Paystack found.
- The app asks: "Payments will go to **KOFI MENSAH**. Is that you?" Only **Yes** turns collecting on. **No** keeps it off and lets them fix the number.
- **Numbers are verified.** A mobile money payout number must first be confirmed with a 6-digit code texted to it (the same check as "My groups" below), so money can't go to a mistyped or someone else's wallet. A bank account is checked by the name Paystack finds for it.
- Stored server-side in `collect_accounts` (owner, subaccount_code, type, display name, last 4 digits, confirmed_at), and per circle in `collect_circles` (owner, circle_id, enabled).

### 2. Member pays

- On the member page, when the circle collects online, each person who owes this round or earlier sees **Pay GH₵208.06** on their record, opened by tapping their name.
- The amount defaults to everything they owe for the oldest unpaid round. They can lower it for a part payment, never raise it above what they owe for that round. One round per payment.
- Email: Paystack requires one. The pay screen has an optional **Email for your receipt** field, so Paystack can email the member a receipt and its support can find the payment. It's remembered on that member's phone (localStorage), passed to Paystack for that payment only, and **not stored by Circle** on the server. If left blank, Circle sends a made-up address that can't receive mail, built from the member id and Circle's domain, and the member page shows the confirmation instead. It's optional because many members don't use email, and asking for one could push them back to paying MoMo directly.
- The function `collect-start` (no sign-in; the link token is the key) takes token, member, round, amount and the optional email. It checks the email's format (and otherwise uses the made-up one), and checks that:
  - the link is active, collecting is on, the circle is in GH₵, and the organizer has a confirmed account;
  - the member is in the circle and owes at least that amount for that round, from the **online copy**, using the shared ledger code. It's bundled for the functions like `sms.js`.
- It saves a `collect_payments` row (reference `pay-<uuid>`, owner, circle, member, round, `A`, `G`, `c`, status `started`). It calls `transaction/initialize` with `channels` MoMo and card, `callback_url` back to the member link, and returns Paystack's checkout address.

### 3. Paystack confirms

- The existing `paystack-webhook` handles both kinds, told apart by reference prefix: `circle-` is Pro, `pay-` is a member payment.
- For `pay-`, a new database function `complete_member_payment(reference, amount, currency)` checks the amount and currency match the row. It marks it `paid` once (a repeat webhook changes nothing), and returns the row.
- The webhook then sends the organizer an instant notification ("Ama paid GH₵200 online for Makola susu"), using the push code that's already there, and the paying member one too ("Your GH₵200 for Makola susu was received") when that member has signed in and confirmed their number.
- Coming back from Paystack, the member page asks the server (`collect-check`), which asks Paystack, so it shows "Payment received" even if the webhook is slow.

### 4. The organizer's phone records it

- Like "I've paid" reports, the app fetches `collect_payments` with status `paid` and not yet recorded. It records each as a payment, with reference "Paystack pay-…" as proof, and a history line "Paid online". No confirming. Then it marks the row `recorded`.
- If that payment row has changed since (the organizer already marked the member paid by hand), the online payment is still recorded. The member then shows as having paid more than owed, which the organizer sorts out as with any overpayment. *(My call: never drop real money silently.)*
- The member page treats a `paid` online payment as paid straight away, before the organizer's phone catches up.

### 5. Turning it off

- Turning collecting off for a circle hides the Pay button at once. Payments already started still complete and are recorded.

### 6. Everyone sees it's new

- Home shows a card once: "New: members can pay you in the app", with **Set it up** and a close button.
- The ⋯ menu item carries a **New** label until it's been opened once. Help gets a "Members paying online" topic.

## Members sign in and see their groups

- Anyone can sign in with the existing email code. In Settings (and from a line on every member page, "In more than one circle? See them all in Circle") there's **My groups**.
- To find their groups, a person confirms their phone number: they type it, the server texts a 6-digit code through Africa's Talking, they type the code. *(This is what "numbers verified" means here: nobody sees a group by typing someone else's number.)* Codes last 10 minutes, allow 5 tries, and a person can ask for at most 3 an hour (5 a day per number).
- The server (`my_groups()`) then finds every circle, from any organizer, where a current member has that number, comparing numbers the way the app does (`024…` and `+23324…` match). It returns each circle's name, this round, whether they've paid, and its member link when the organizer has one turned on. Tapping a group opens its member page. A circle whose organizer turned the link off shows "Your organizer hasn't shared this circle's page".
- Home shows "Groups you're in" under your own circles when there are any.
- Confirmed numbers live in `verified_phones` (account, number), readable and removable by their owner only.

## Safety

- All amounts come from the server's copy of the circle, never from the browser. The browser sends only token, member, round and requested amount, and the server caps that amount.
- A member can't have two `started` payments for the same round at once (unique index). A new one replaces an old `started` one only if Paystack says the old one wasn't paid.
- Webhooks are checked with the existing Paystack signature check.
- New tables are server-only (RLS on, no client grants), except what the organizer's app needs to read and mark as recorded.

## Build order

1. Migration `0012`: phone codes, `verified_phones`, `my_groups()`, and the payment tables below. Applied with the Supabase CLI from here.
2. Migration `0012_collect_payments.sql`: the tables, `collect_settings`, `complete_member_payment`, and `get_shared_circle` extended with `collecting` and online payments.
3. Shared fee calculation (`src/lib/collect-fees.ts`), tested and bundled for the functions.
4. `collect-setup` with the organizer's setup sheet.
5. `collect-start` with the member page's Pay flow.
6. Webhook routing, the organizer's phone recording payments, and the notification.
7. `phone-verify` function, My groups screen, Home section, member page line.
8. The "New" card, menu label and Help topic.
9. Tests, a full code review, fixes, then an end-to-end run against a local backend with a fake Paystack and fake SMS. Deploy the functions and the migration. The first real payout to MoMo is checked by the user, in test mode first.

## Left to the builder

Screen layout and wording following the app's style, error messages, how often the app checks for new online payments (as for reports), and the exact test cases beyond the list above.
