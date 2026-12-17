// Asks Paystack whether a payment went through, when someone comes back from the checkout.
// The webhook normally gets there first; this covers the times it's late, missed or not set up.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { preflight, reply } from '../_shared/http.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()

  const secret = Deno.env.get('PAYSTACK_SECRET_KEY')
  if (!secret) {
    console.error('PAYSTACK_SECRET_KEY is not set')
    return reply(500, { error: 'not_set_up' })
  }
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const { data: { user } } = await admin.auth.getUser(token)
  if (!user) return reply(401, { error: 'sign_in_first' })

  // Only this person's own checkouts.
  const { reference } = await req.json().catch(() => ({ reference: null }))
  const { data: payment, error } = await admin
    .from('pro_payments').select('status').eq('reference', String(reference)).eq('owner_id', user.id).maybeSingle()
  if (error) {
    console.error(error)
    return reply(500, { error: 'try_again' })
  }
  if (!payment) return reply(404, { error: 'unknown_payment' })
  if (payment.status === 'paid') return reply(200, { status: 'paid' })

  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret}` },
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.status) {
    console.error('Paystack could not check the payment', response.status, result?.message)
    return reply(502, { error: 'try_again' })
  }
  if (result.data.status === 'failed') return reply(200, { status: 'failed' })
  if (result.data.status !== 'success') return reply(200, { status: 'waiting' })

  // Counts each payment once, even if the webhook arrives at the same moment.
  const { error: saveError } = await admin.rpc('complete_pro_payment', {
    p_reference: reference, p_amount_minor: result.data.amount, p_currency: result.data.currency,
  })
  if (saveError) {
    console.error(saveError)
    return reply(500, { error: 'try_again' })
  }
  const { data: after } = await admin.from('pro_payments').select('status').eq('reference', reference).single()
  return reply(200, { status: after?.status === 'paid' ? 'paid' : 'waiting' })
})
