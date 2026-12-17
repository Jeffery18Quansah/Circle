// "Send SMS" in the app: texts the chosen members right now, for a signed-in organizer with Pro.
// The wording and amounts come from the organizer's online copy, so this can't be used to send anything else.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { preflight, reply } from '../_shared/http.ts'
import { sendSms } from '../_shared/africastalking.ts'
import { loadCircle } from '../_shared/circle-data.ts'
import { remindSms } from '../_shared/sms.js' // built from src/lib/sms.ts

const MOST = 100
const AT_ONCE = 5

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const { data: { user } } = await db.auth.getUser(token)
  if (!user) return reply(401, { error: 'sign_in_first' })

  const { circleId, memberIds, organizer } = (await req.json().catch(() => null)) ?? {}
  if (typeof circleId !== 'string' || typeof organizer !== 'string' || !organizer.trim()
    || !Array.isArray(memberIds) || !memberIds.length || memberIds.length > MOST) return reply(400, { error: 'bad_request' })

  // What happened for each person: sent, failed, no_number, not_owing, not_set_up, or a reason from claim_manual_sms.
  const results: Record<string, string> = {}
  let setupProblem = false
  try {
    const data = await loadCircle(db, user.id, circleId)
    if (!data) return reply(404, { error: 'not_saved' })

    const remind = async (memberId: string): Promise<string> => {
      const sms = remindSms(data.circle, data.members, data.payments, organizer, memberId)
      if (typeof sms === 'string') return sms
      const { data: claim, error } = await db.rpc('claim_manual_sms', {
        p_owner: user.id, p_circle_id: circleId, p_member_id: memberId, p_round: sms.round,
      })
      if (error) throw error
      if (!claim.id) return claim.reason

      const result = await sendSms(sms.to, sms.text)
      if (result.status === 'setup_problem') {
        console.error("Africa's Talking:", result.detail)
        setupProblem = true
        await db.from('sms_messages').delete().eq('id', claim.id) // nothing went out, so it doesn't count
        return 'not_set_up'
      }
      await db.from('sms_messages')
        .update({ status: result.status, detail: result.status === 'failed' ? result.detail : null }).eq('id', claim.id)
      return result.status
    }

    const ids = [...new Set(memberIds.map(String))]
    for (let i = 0; i < ids.length; i += AT_ONCE) {
      await Promise.all(ids.slice(i, i + AT_ONCE).map(async (id) => { results[id] = setupProblem ? 'not_set_up' : await remind(id) }))
    }
  } catch (e) {
    console.error(e)
    // Some may already be out, so say what's known. Anyone missing shows as "try again".
    if (!Object.keys(results).length) return reply(500, { error: 'try_again' })
  }
  return reply(200, { results })
})
