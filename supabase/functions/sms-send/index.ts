// Texts everyone who still owes, for organizers with Pro who turned automatic texts on.
// A daily schedule in Supabase starts it (see README). Running it again the same day sends nothing twice.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { reply } from '../_shared/http.ts'
import { sendSms } from '../_shared/africastalking.ts'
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
    const mine = (table: string, columns: string) => db.from(table).select(columns).eq('owner_id', owner).eq('circle_id', circleId)
    const [circle, members, payments, reports] = await Promise.all([
      db.from('circles').select('name, amount, currency, frequency, start_date, current_round, status')
        .eq('owner_id', owner).eq('id', circleId).eq('deleted', false).maybeSingle(),
      mine('members', 'id, circle_id, name, phone, position, joined_round, left_round, turns').eq('deleted', false),
      mine('payments', 'round, member_id, amount, fine').eq('deleted', false),
      mine('payment_reports', 'member_id').eq('status', 'pending'),
    ])
    for (const r of [circle, members, payments, reports]) if (r.error) throw r.error
    if (!circle.data) return [] // deleted

    const c = circle.data
    const optional = (x: unknown) => (x === null ? undefined : Number(x))
    // deno-lint-ignore no-explicit-any
    const rows = (r: { data: unknown }) => r.data as any[]
    return planSms(
      {
        name: c.name, amount: Number(c.amount), currency: c.currency, frequency: c.frequency,
        startDate: c.start_date, currentRound: c.current_round, status: c.status,
      },
      rows(members).map((m) => ({
        id: m.id, circleId: m.circle_id, name: m.name, phone: m.phone ?? undefined, position: m.position,
        joinedRound: m.joined_round ?? undefined, leftRound: m.left_round ?? undefined, turns: m.turns ?? undefined,
      })),
      rows(payments).map((p) => ({ round: p.round, memberId: p.member_id, amount: optional(p.amount), fine: optional(p.fine) })),
      organizer,
      new Set(rows(reports).map((r) => r.member_id)),
    )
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
