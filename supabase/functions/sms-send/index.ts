// Texts everyone who still owes, for organizers with Pro who turned automatic texts on.
// A daily schedule in Supabase starts it (see README). Running it again the same day sends nothing twice.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { reply } from '../_shared/http.ts'
import { sendSms } from '../_shared/africastalking.ts'
import { loadCircle } from '../_shared/circle-data.ts'
import { planSms } from '../_shared/sms.js' // built from src/lib/sms.ts

const PAGE = 500
const AT_ONCE = 5

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const { data: runner } = await db.from('sms_runner').select('token').single()
  if (!runner || req.headers.get('x-run-token') !== runner.token) return reply(401, { error: 'not_allowed' })
  const { data: settings } = await db.from('sms_settings').select('enabled').single()
  if (!settings?.enabled) return reply(200, { off: true })

  const total = { sent: 0, failed: 0, skipped: 0 }
  let problem: string | null = null

  for (let from = 0; !problem; from += PAGE) {
    const { data: circles, error } = await db.from('sms_circles').select('owner_id, circle_id, organizer_name')
      .eq('enabled', true).order('owner_id').order('circle_id').range(from, from + PAGE - 1)
    if (error) return fail(error)

    for (const c of circles) {
      let planned
      try {
        planned = await plan(c.owner_id, c.circle_id, c.organizer_name)
      } catch (e) {
        console.error('Skipped circle', c.circle_id, e) // one bad circle shouldn't stop the others
        continue
      }
      for (let i = 0; i < planned.length && !problem; i += AT_ONCE) {
        await Promise.all(planned.slice(i, i + AT_ONCE).map((p) => deliver(c.owner_id, c.circle_id, p)))
      }
      if (problem) break
    }
    if (circles.length < PAGE) break
  }

  console.log('SMS run', total, problem ?? '')
  return reply(problem ? 502 : 200, { ...total, problem })

  async function plan(owner: string, circleId: string, organizer: string) {
    const [data, reports] = await Promise.all([
      loadCircle(db, owner, circleId),
      db.from('payment_reports').select('member_id').eq('owner_id', owner).eq('circle_id', circleId).eq('status', 'pending'),
    ])
    if (reports.error) throw reports.error
    if (!data) return [] // deleted
    return planSms(data.circle, data.members, data.payments, organizer, new Set(reports.data.map((r) => r.member_id)))
  }

  async function deliver(owner: string, circleId: string, p: { memberId: string; round: number; kind: string; to: string; text: string }) {
    const { data: id, error } = await db.rpc('claim_sms', {
      p_owner: owner, p_circle_id: circleId, p_member_id: p.memberId, p_round: p.round, p_kind: p.kind,
    })
    if (error) console.error(error)
    if (!id) return void total.skipped++

    const result = await sendSms(p.to, p.text)
    if (result.status === 'setup_problem') {
      problem = result.detail
      await db.from('sms_messages').delete().eq('id', id) // nothing went out, so the next run may try again
      return
    }
    total[result.status]++
    await db.from('sms_messages')
      .update({ status: result.status, detail: result.status === 'failed' ? result.detail : null }).eq('id', id)
  }
})

function fail(error: unknown) {
  console.error(error)
  return reply(500, { error: 'try_again' })
}
