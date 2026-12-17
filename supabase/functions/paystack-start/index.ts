// Starts a Pro payment: makes a Paystack checkout for the signed-in organizer and returns its address.
// Secrets it needs: PAYSTACK_SECRET_KEY, and SITE_URL (the app's address, no slash at the end).
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  const secret = Deno.env.get('PAYSTACK_SECRET_KEY')
  const site = Deno.env.get('SITE_URL')?.replace(/\/+$/, '')
  if (!secret || !site) {
    console.error('PAYSTACK_SECRET_KEY or SITE_URL is not set')
    return reply(500, { error: 'not_set_up' })
  }
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  // Who is paying? Never trust an id sent by the browser.
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const { data: { user } } = await admin.auth.getUser(token)
  if (!user?.email) return reply(401, { error: 'sign_in_first' })

  const { plan } = await req.json().catch(() => ({ plan: null }))
  if (plan !== 'monthly' && plan !== 'yearly') return reply(400, { error: 'unknown_plan' })

  // The price comes from the database, not from the browser.
  const { data: price, error: priceError } = await admin
    .from('pro_prices').select('amount_minor, currency').eq('plan', plan).single()
  if (priceError) {
    console.error(priceError)
    return reply(500, { error: 'no_price' })
  }

  const reference = `circle-${crypto.randomUUID()}`
  const { error: saveError } = await admin.from('pro_payments').insert({
    reference, owner_id: user.id, plan, amount_minor: price.amount_minor, currency: price.currency,
  })
  if (saveError) {
    console.error(saveError)
    return reply(500, { error: 'could_not_save' })
  }

  const response = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: user.email,
      amount: price.amount_minor,
      currency: price.currency,
      reference,
      channels: ['mobile_money', 'card'],
      callback_url: `${site}/`, // Paystack adds ?reference=...
      metadata: { plan, cancel_action: `${site}/#/pro` },
    }),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.status) {
    console.error('Paystack refused the checkout', response.status, result?.message)
    return reply(502, { error: 'paystack_refused' })
  }
  return reply(200, { url: result.data.authorization_url })
})
