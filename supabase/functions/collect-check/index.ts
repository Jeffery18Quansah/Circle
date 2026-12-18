// When a member comes back from Paystack's checkout, the member page asks whether their payment went through.
// The webhook normally gets there first; this covers the times it's late or missed. No sign-in: the reference
// is random and only works with the link it was started from.
//   { token, reference } → { status: 'paid' | 'failed' | 'waiting' }
import { createClient } from 'npm:@supabase/supabase-js@2'
import { preflight, reply } from '../_shared/http.ts'
import { paystack } from '../_shared/paystack.ts'
import { completeMemberPayment } from '../_shared/collect-complete.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const body = await req.json().catch(() => ({}))
  const token = String(body.token ?? '')
  const reference = String(body.reference ?? '')
  if (!/^[a-f0-9]{32}$/.test(token) || !/^pay-[a-f0-9-]{36}$/.test(reference)) return reply(400, { error: 'bad_request' })

  const { data: link } = await db.from('share_links').select('owner_id, circle_id').eq('token', token).maybeSingle()
  const { data: payment } = await db.from('collect_payments').select('status, owner_id, circle_id').eq('reference', reference).maybeSingle()
  if (!link || !payment || payment.owner_id !== link.owner_id || payment.circle_id !== link.circle_id) {
    return reply(404, { error: 'unknown_payment' })
  }
  if (payment.status === 'paid' || payment.status === 'recorded') return reply(200, { status: 'paid' })

  const check = await paystack<{ status: string; amount: number; currency: string }>(`/transaction/verify/${encodeURIComponent(reference)}`)
  if (!check.ok) return reply(200, { status: 'waiting' })
  if (check.data?.status === 'failed' || check.data?.status === 'reversed') return reply(200, { status: 'failed' })
  if (check.data?.status !== 'success') return reply(200, { status: 'waiting' })
  try {
    const paid = await completeMemberPayment(db, reference, check.data.amount, check.data.currency)
    return reply(200, { status: paid ? 'paid' : 'failed' })
  } catch (err) {
    console.error(err)
    return reply(500, { error: 'try_again' })
  }
})
