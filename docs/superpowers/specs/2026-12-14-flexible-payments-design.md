# Flexible payments: design

## Why

Organizers fall back to a paper notebook whenever a circle does something the app can't record. Real susus
take part payments, have people holding two slots, friends sharing one slot, turn swaps, an organizer's cut
and late fines. This change lets the app record all of those, so it can stay the single record.

## Goals

- **Part payments.** Record any amount against a person's contribution for a round. A person counts as paid
  once what they've paid reaches what they owe for that round. Old records with no amount count as paid in full.
- **Two slots.** One person can hold two turns. They pay double each round, collect twice, and appear as one
  person with one balance.
- **Shared slot.** Two people can share one turn. Each owes half each round and is chased separately, and the
  pot is split evenly between them at payout. (Decided by the owner: always an even split, chased separately.)
- **Swap turns.** Swap two turns that haven't been paid out yet in one action. The history gets one line.
- **Organizer's cut.** An optional fee per payout, either a fixed amount or a percentage of the pot. The payout
  screen shows the pot, the fee and what the recipient gets.
- **Late fines.** Added by hand, not automatically, so the organizer can let people off. A fine adds to what
  that person owes for that round.

## Non-goals

- Automatic fines, fine schedules, or fines that go into the pot. Fines are owed to the organizer.
- More than two people in one slot, or someone holding both a shared slot and a slot of their own.
- Uneven splits of a shared slot.

## Anti-goals

- The quick path must not get slower: tapping a name still marks them paid in full, and "Mark all paid" still works.
- Existing circles, backups, the cloud copy and member links must keep working without any migration of their data.

## Approaches considered

1. **Separate turns from people with a new `turns` table.** This is the cleanest model, but it needs a new
   table everywhere: Dexie, Supabase, sync, backup and the member link function.
2. **Give each person a list of the turns they hold (chosen).** Add `turns?: number[]` to a member, and keep
   `position` equal to their first turn. A shared turn is two people with the same turn number. This means no
   new table, old rows mean exactly what they did before, and one function works out each person's share.
3. **Enter a two-slot person as two people.** There's no model change, but their balance is split, reminders
   go twice, and a shared slot can't be shown at all.

## Model (my calls)

- `Member.turns?: number[]` holds the rounds this person collects in. When it's missing, it's `[position]`.
  A person's share is the sum, over their turns, of 1 ÷ the number of people holding that turn: 1, 2 or ½.
- `Payment.amount` becomes the running total paid for that round. `Payment.fine?` and `Payment.fineNote?` record a
  fine. A row can now exist without being "paid", for example a fine with nothing paid yet.
  What's due = circle amount × share + fine.
- `Payout.fee?` stores the fee. `Payout.amount` stays what was actually paid out, after the fee.
- `Circle.feeType?: 'fixed' | 'percent'` and `Circle.feeValue?: number`.
- Rounds in a cycle = the number of distinct turns, no longer the number of people.
- All of this logic lives in one pure module, `src/lib/ledger.ts`, used by both the organizer app and the member page.
- The cloud copy needs migration `0004_flexible_payments.sql`: new nullable columns, plus a new `get_shared_circle`.

## Left to the builder

The exact wording and layout of new sheets, following the existing sheets in `CircleSheets.tsx`.
