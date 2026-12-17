// Instant push notification when a member submits "I've paid" on the shared member page.
// Invoked by the payment_reports trigger from 0009_push_safety.sql.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { reply } from '../_shared/http.ts'
import { initWebPush, sendPushToSubs } from '../_shared/webpush.ts'
import { formatReportPush } from '../_shared/push-plan.js' // built from src/lib/push-plan.ts

interface ReportRecord {
  id: string
  owner_id: string
  circle_id: string
  member_id: string
  amount: number
  status?: string
  notified_at?: string | null
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const { data: runner } = await db.from('push_runner').select('token').single()
  if (!runner || req.headers.get('x-run-token') !== runner.token) return reply(401, { error: 'not_allowed' })

  const setupProblem = initWebPush()
  if (setupProblem) return reply(502, { error: setupProblem })

  let body: { record?: ReportRecord }
  try {
    body = await req.json()
  } catch {
    return reply(400, { error: 'bad_json' })
  }

  const record = body.record
  if (!record?.id || !record.owner_id || !record.circle_id) return reply(400, { error: 'missing_record' })
  if (record.status && record.status !== 'pending') return reply(200, { skipped: 'not_pending' })
  if (record.notified_at) return reply(200, { skipped: 'already_notified' })

  const [prefsRes, subsRes, circleRes, memberRes] = await Promise.all([
    db.from('push_preferences').select('reports').eq('owner_id', record.owner_id).maybeSingle(),
    db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('owner_id', record.owner_id),
    db.from('circles').select('name, currency').eq('owner_id', record.owner_id).eq('id', record.circle_id).maybeSingle(),
    db.from('members').select('name').eq('owner_id', record.owner_id).eq('circle_id', record.circle_id).eq('id', record.member_id).maybeSingle(),
  ])

  if (prefsRes.data && prefsRes.data.reports === false) return reply(200, { skipped: 'disabled' })
  if (!subsRes.data?.length || !circleRes.data) return reply(200, { skipped: 'no_subscriptions' })

  const msg = formatReportPush({
    circleId: record.circle_id,
    circleName: circleRes.data.name,
    memberName: memberRes.data?.name ?? 'A member',
    amount: Number(record.amount),
    currency: circleRes.data.currency,
    reportId: record.id,
  })

  const res = await sendPushToSubs(db, subsRes.data, msg)
  if (res.sent > 0) await db.from('payment_reports').update({ notified_at: new Date().toISOString() }).eq('id', record.id)
  return reply(200, res)
})
