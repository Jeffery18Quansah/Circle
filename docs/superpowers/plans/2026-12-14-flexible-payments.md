# Flexible payments: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record part payments, two-slot and shared-slot members, turn swaps, an organizer's cut and late fines.

**Architecture:** A new pure module, `src/lib/ledger.ts`, works out turns, shares, what each person owes and has
paid per round, and payout splits. Both the organizer app (`lib/circle.ts` snapshot) and the member page use it.
Storage gains only optional fields, so old data keeps its meaning.

**Tech stack:** React 19, Dexie, Supabase, Vite 8, TypeScript, plus Vitest (new dev dependency) for the ledger tests.

**Spec:** `docs/superpowers/specs/2026-12-14-flexible-payments-design.md`

## Global constraints

- Old rows have no `turns`, `fine` or `fee`, and an old payment may have no `amount`. These mean: turns = `[position]`,
  no fine, no fee, and paid in full.
- `Member.position` always equals the member's first turn.
- A turn has one or two holders. A person holds either one unshared turn, two unshared turns, or one shared turn.
- Money is rounded to 2 decimal places, using `round2(x) = Math.round(x * 100) / 100`.

## Review focus

1. **Legacy circle with no new fields:** it must look and behave exactly as before. Ledger test: `legacy circle`.
2. **Partly paid, then tapped:** it pays the rest (it does not clear it). Covered by `togglePayment` (manual check).
3. **Fine with nothing paid:** the person shows as unpaid and owes base + fine. Ledger test: `fine without payment`.
4. **Shared turn payout:** the fee comes off the pot once, then the rest is split evenly. Ledger test: `shared payout split`.
5. **A person left mid-cycle:** turns they no longer hold are ignored, so the round count doesn't change. Ledger test: `left member turns ignored`.

---

### Task 1: Ledger module and tests

**Files:** create `src/lib/ledger.ts` and `src/lib/ledger.test.ts`; modify `package.json` (vitest, `"test": "vitest run"`).

**Produces:**
- `turnsOf(m: Pick<Member,'turns'|'position'>): number[]`
- `interface Turn { round: number; holders: Member[] }`, `buildTurns(everyone: Member[]): Turn[]`
- `shareOf(memberId: string, turns: Turn[]): number`
- `interface Due { member: Member; round: number; base: number; fine: number; due: number; paid: number; balance: number }`
- `interface Ledger { turns: Turn[]; rounds: number; pot: number; shares: Map<string, number>; due(member: Member, round: number): Due; thisRound: Due[]; owed: Due[] }`
- `buildLedger(c: Pick<Circle,'amount'|'currentRound'|'status'>, everyone: Member[], payments: Payment[]): Ledger`
- `feeFor(c: Pick<Circle,'feeType'|'feeValue'>, pot: number): number`
- `payoutSplit(c, pot: number, holders: number): { fee: number; net: number; each: number }`

Tests: `legacy circle`, `two-slot pays double and holds two turns`, `shared turn halves`, `part payment balance`,
`fine without payment`, `fixed and percent fee`, `shared payout split`, `left member turns ignored`.

### Task 2: Storage and actions

**Files:** modify `src/lib/db.ts`, `src/lib/circle.ts`, `src/lib/rounds.ts` (re-export ledger helpers), `src/lib/native.ts`.

- New optional fields, as in the spec.
- `Snapshot` gains `ledger: Ledger`. `paidIds` means paid in full this round; `unpaid` means current members with a balance this round; `owed` becomes `Due[]`.
- Actions:
  - `recordPayment(c, round, member, amount)`
  - `togglePayment` (pays the remaining balance, or clears the payment when already paid in full)
  - `markAllPaid` / `undoMarkAllPaid` (undo puts back the previous rows)
  - `setFine(c, round, member, amount, note)` (amount 0 removes the fine)
  - `swapTurns(c, a, b)`
  - `payOut(c)` (fee and holders)
  - `createCircle` (members carry `turns`) and `startNextCycle` (keeps the turns)
  - `updateCircle(circle, { name, amount, color, feeType, feeValue, people, turns })`
- Message texts use amounts from the ledger.

### Task 3: Circle screen

**Files:** modify `src/screens/CircleDetail.tsx` and `src/screens/CircleSheets.tsx`; modify `src/components/Ring.tsx` (one bead per turn).

- Rows are per person: share caption, part-paid badge ("GH₵100 of 200"), and a ⋯ button that opens a payment sheet
  with: pay the rest, record an amount, add or remove a fine, and proof.
- The schedule is per turn, with a "Swap turns" sheet.
- The payout sheet shows the pot, the fee, the net amount and the split.
- The round sheet shows amounts paid.

### Task 4: Creating and editing circles

**Files:** create `src/components/TurnList.tsx` (reorder, remove, give a second slot, share with someone, unshare);
modify `src/screens/NewCircle.tsx` (step 3 uses TurnList; step 1 gets the organizer's cut) and `src/screens/EditCircle.tsx`.

### Task 5: Member page, export, home, cloud

**Files:** modify `src/view/*`, `src/lib/export.ts`, `src/screens/Home.tsx`, `src/screens/Unpaid.tsx`, `src/lib/sync.ts`;
create `supabase/migrations/0004_flexible_payments.sql`.

### Task 6: Verify

Run `npm test` and `npm run build`. Then, in the browser: the sample circle still looks the same; a part payment; a fine;
a two-slot person and a shared slot in a new circle; a swap; a payout with a percentage fee.
