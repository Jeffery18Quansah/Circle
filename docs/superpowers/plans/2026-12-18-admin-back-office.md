# Admin back office Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin-only page at `#/admin` showing Circle's earnings, stuck payments, Pro, sign-ups and SMS, with the rate and switch settings editable and logged.

**Architecture:** Security-definer SQL functions (`is_admin`, `admin_overview`, `admin_save_settings`) check an `admins` table on the server. The React page calls them through `supabase.rpc`. No new Edge Function.

**Tech Stack:** Postgres (Supabase), React 19, TypeScript, Tailwind v4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-admin-back-office-design.md`

## Global Constraints

- Admin status is decided only in SQL; the browser's `is_admin()` result only hides or shows the Settings link.
- All money stored in minor units (pesewas); shown as `GH₵1,234.56`.
- Migration applied with `npx supabase db push --remote=ahtrxfzinjypdcsutkjh`; never print keys.
- Commit only files this plan touches; branch `feature/web-app`; never push `main`.

## Review Focus

- A signed-in non-admin calls `admin_overview()` or `admin_save_settings()` directly → `not_admin` error, nothing returned or changed.
- Anonymous caller → no execute permission.
- An out-of-range or non-numeric setting (e.g. `circle_percent: 25`, `"abc"`, negative price) → rejected before anything is saved, nothing logged.
- Saving only some keys leaves the other settings untouched.
- Empty database (no payments, no texts) → page shows zeros, not errors.

---

### Task 1: Migration `0013_admin.sql`

**Files:** Create `supabase/migrations/0013_admin.sql`

**Produces:**
- `public.is_admin() returns boolean` (authenticated)
- `public.admin_overview() returns jsonb` (authenticated; raises `not_admin`)
  Shape: `{ now, settings: {collectEnabled, circlePercent, paystackPercent, capMinor, proMonthlyMinor, proYearlyMinor, smsEnabled, smsMonthlyLimit, smsCostMinor}, totals: {month: T, all: T}, attention: {unfinished: [P], unrecorded: [P], unconfirmedAccounts: [A], failedTexts: n, proUnfinished: n}, recent: {payments: [P], pro: [Pro], signups: [U]}, sms: {topOwners: [{email, sent}]} }` where
  `T = {payments, paidInMinor, circleMinor, organizerMinor, proPayments, proMinor, signups, circles, textsSent, textsFailed}`,
  `P = {reference, email, circleName, round, amountMinor, circleMinor, totalMinor, status, createdAt, paidAt}`,
  `A = {email, kind, bankName, accountName, updatedAt}`, `Pro = {email, plan, amountMinor, status, createdAt}`, `U = {email, createdAt, circles, pro}`.
- `public.admin_save_settings(p jsonb) returns jsonb` (authenticated; raises `not_admin` / `bad_setting:<key>`); keys as in `settings` except `paystackPercent`/`capMinor`; returns `admin_overview()->'settings'`.

- [ ] Write the migration: tables `admins`, `admin_settings` (default `sms_cost_minor` null), `admin_log`; RLS on, revoke all from anon/authenticated; the three functions; revoke execute from public/anon, grant to authenticated.
- [ ] Apply: `npx supabase db push --remote=ahtrxfzinjypdcsutkjh` → "Finished supabase db push".
- [ ] Check with the publishable key as anon (REST rpc): `is_admin` → `false`, `admin_overview` → error. Commit.

### Task 2: `src/lib/admin.ts`

**Files:** Create `src/lib/admin.ts`, `src/lib/admin.test.ts`

**Produces:** types `AdminOverview`, `AdminSettings`; `checkAdmin(): Promise<boolean>`; `loadOverview(): Promise<AdminOverview>`; `saveSettings(changes: Partial<AdminSettings>): Promise<AdminSettings>`; `money(minor: number, currency = 'GHS'): string`; `parseSettingsForm(form: Record<string,string>, current: AdminSettings): { changes: Partial<AdminSettings> } | { error: string }`.

- [ ] Tests: `money(123456) === 'GH₵1,234.56'`, `money(0) === 'GH₵0.00'`; `parseSettingsForm` returns only changed keys, converts cedis to pesewas (`'25'` → `2500`), rejects `circlePercent` ≥ 20 or < 0, non-numbers, prices ≤ 0, negative limit; blank SMS cost → `null`.
- [ ] Run `npx vitest run src/lib/admin.test.ts` → fail, implement, pass. Commit.

### Task 3: Admin page and Settings link

**Files:** Create `src/screens/Admin.tsx`; Modify `src/App.tsx` (route `/admin`), `src/screens/Settings.tsx` (row shown when `checkAdmin()` is true).

- [ ] Page sections: Totals (This month / All time toggle), Needs attention, Recent (Online payments / Pro / Sign-ups tabs), SMS (top senders this month), Settings form with Save. Non-admin → "This page is for Circle's team." Loading and error states.
- [ ] `npm run build` and `npm test` pass; check in the browser preview. Commit.

### Task 4: Review, admins, push

- [ ] Whole-change review; fix findings.
- [ ] Add admins by email with SQL once the user names them.
- [ ] `git push origin feature/web-app`.
