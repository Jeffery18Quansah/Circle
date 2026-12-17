// Scheduled daily push notifications for organizers: collection due/overdue, payout nudges, and any unnotified reports.
// The daily pg_cron job from 0009_push_safety.sql starts it. Running it again the same day sends nothing twice.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { reply } from '../_shared/http.ts'
import { initWebPush, sendPushToSubs, type PushSub } from '../_shared/webpush.ts'
import { formatReportPush, planPushNotifications, todayIn } from '../_shared/push-plan.js' // built from src/lib/push-plan.ts

// Supabase returns at most 1000 rows per request, so every list is read in pages.
const PAGE = 1000

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

/** Reads every row of a query, page by page. `build` must apply a stable order. */
async function readAll(build: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>) {
  const rows: Row[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) return rows
  }
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const { data: runner } = await db.from('push_runner').select('token').single()
  if (!runner || req.headers.get('x-run-token') !== runner.token) return reply(401, { error: 'not_allowed' })

  const setupProblem = initWebPush()
  if (setupProblem) return reply(502, { error: setupProblem })

  let allSubs: Row[]
  try {
    allSubs = await readAll((from, to) => db.from('push_subscriptions')
      .select('id, owner_id, endpoint, p256dh, auth').order('id').range(from, to))
  } catch (e) {
    return fail(e)
  }

  // Group devices by organizer.
  const byOwner = new Map<string, PushSub[]>()
  for (const s of allSubs) {
    const list = byOwner.get(s.owner_id) ?? []
    list.push({ id: s.id, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth })
    byOwner.set(s.owner_id, list)
  }

  const total = { sent: 0, failed: 0, skipped: 0 }

  for (const [ownerId, subs] of byOwner) {
    try {
      await notifyOwner(ownerId, subs)
    } catch (e) {
      console.error('Skipped owner', ownerId, e) // one bad account shouldn't stop the others
    }
  }

  console.log('Push run', total)
  return reply(200, total)

  async function notifyOwner(ownerId: string, subs: PushSub[]) {
    const { data: prefsRow, error: prefsErr } = await db.from('push_preferences')
      .select('reminders, reports, payouts, timezone').eq('owner_id', ownerId).maybeSingle()
    if (prefsErr) throw prefsErr
    const prefs = prefsRow ?? { reminders: true, reports: true, payouts: true, timezone: null }
    const today = todayIn(prefs.timezone)

    // 1. Collection reminders and payout nudges, one circle at a time so no list gets near the row limit.
    if (prefs.reminders || prefs.payouts) {
      const circles = await readAll((from, to) => db.from('circles')
        .select('id, name, amount, currency, frequency, start_date, current_round, status, sample, fee_type, fee_value')
        .eq('owner_id', ownerId).eq('deleted', false).eq('status', 'active').order('id').range(from, to))

      for (const c of circles) {
        try {
          await notifyCircle(ownerId, subs, c, prefs, today)
        } catch (e) {
          console.error('Skipped circle', c.id, e)
        }
      }
    }

    // 2. Pending "I've paid" reports the instant trigger missed (e.g. the function was down).
    if (prefs.reports) {
      const pending = await readAll((from, to) => db.from('payment_reports')
        .select('id, circle_id, member_id, amount')
        .eq('owner_id', ownerId).eq('status', 'pending').is('notified_at', null).order('id').range(from, to))

      for (const rep of pending) {
        const [{ data: circle }, { data: member }] = await Promise.all([
          db.from('circles').select('name, currency').eq('owner_id', ownerId).eq('id', rep.circle_id).maybeSingle(),
          db.from('members').select('name').eq('owner_id', ownerId).eq('circle_id', rep.circle_id).eq('id', rep.member_id).maybeSingle(),
        ])
        if (!circle) continue
        const res = await sendPushToSubs(db, subs, formatReportPush({
          circleId: rep.circle_id,
          circleName: circle.name,
          memberName: member?.name ?? 'A member',
          amount: Number(rep.amount),
          currency: circle.currency,
          reportId: rep.id,
        }))
        total.sent += res.sent
        total.failed += res.failed
        // Only mark it once it reached a device, so the next run tries again otherwise.
        if (res.sent > 0) await db.from('payment_reports').update({ notified_at: new Date().toISOString() }).eq('id', rep.id)
      }
    }
  }

  async function notifyCircle(ownerId: string, subs: PushSub[], c: Row, prefs: Row, today: string) {
    const mine = (table: string, columns: string) => (from: number, to: number) =>
      db.from(table).select(columns).eq('owner_id', ownerId).eq('circle_id', c.id).eq('deleted', false)
        .order('id').range(from, to)

    const [members, payments, payouts] = await Promise.all([
      readAll(mine('members', 'id, circle_id, name, position, joined_round, left_round, turns')),
      readAll(mine('payments', 'id, round, member_id, amount, fine')),
      readAll(mine('payouts', 'id, round')),
    ])

    const optional = (x: unknown) => (x === null || x === undefined ? undefined : Number(x))
    const planned = planPushNotifications(
      {
        id: c.id, name: c.name, amount: Number(c.amount), currency: c.currency, frequency: c.frequency,
        startDate: c.start_date, currentRound: c.current_round, status: c.status, sample: c.sample ?? undefined,
        feeType: c.fee_type ?? undefined, feeValue: optional(c.fee_value),
      },
      members.map((m) => ({
        id: m.id, circleId: m.circle_id, name: m.name, position: m.position,
        joinedRound: m.joined_round ?? undefined, leftRound: m.left_round ?? undefined, turns: m.turns ?? undefined,
      })),
      payments.map((p) => ({ round: p.round, memberId: p.member_id, amount: optional(p.amount), fine: optional(p.fine) })),
      new Set(payouts.map((p) => p.round)),
      { reminders: prefs.reminders, reports: prefs.reports, payouts: prefs.payouts },
      today,
    )

    for (const item of planned) {
      // Claim it first (unique per owner, circle, round, kind) so two runs at once can't both send it.
      const { data: claimed, error: claimErr } = await db.from('push_log')
        .insert({ owner_id: ownerId, circle_id: item.circleId, round: item.round, kind: item.kind })
        .select('id').maybeSingle()
      if (claimErr?.code === '23505' || (!claimErr && !claimed)) { total.skipped++; continue }
      if (claimErr) throw claimErr

      const res = await sendPushToSubs(db, subs, { title: item.title, body: item.body, url: item.url, tag: item.tag })
      total.sent += res.sent
      total.failed += res.failed
      // Nothing reached a device: release the claim so the next run (or tomorrow's) tries again.
      if (res.sent === 0) await db.from('push_log').delete().eq('id', claimed!.id)
    }
  }
})

function fail(error: unknown) {
  console.error(error)
  return reply(500, { error: 'try_again' })
}
