// Paystack calls this when a payment succeeds, even if the person never comes back to the app.
// Put its address in Paystack: Settings > API Keys & Webhooks > Webhook URL.
// References starting circle- are Pro passes; pay- are members paying their contribution online.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { signedByPaystack } from '../_shared/signature.ts'
import { completeMemberPayment } from '../_shared/collect-complete.ts'

Deno.serve(async (req) => {
  const body = await req.text()
  const secret = Deno.env.get('PAYSTACK_SECRET_KEY') ?? ''
  if (!(await signedByPaystack(body, req.headers.get('x-paystack-signature'), secret))) {
    return new Response('bad signature', { status: 401 })
  }

  const event = JSON.parse(body)
  if (event.event !== 'charge.success' || event.data?.status !== 'success') return new Response('ignored')

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const reference = String(event.data.reference ?? '')

  if (reference.startsWith('pay-')) {
    try {
      const paid = await completeMemberPayment(admin, reference, event.data.amount, event.data.currency)
      if (!paid) console.log('Nothing to add for', reference)
      return new Response('ok')
    } catch (err) {
      console.error(err)
      return new Response('try again', { status: 500 }) // Paystack sends it again later
    }
  }

  const { data: counted, error } = await admin.rpc('complete_pro_payment', {
    p_reference: reference, p_amount_minor: event.data.amount, p_currency: event.data.currency,
  })
  if (error) {
    console.error(error)
    return new Response('try again', { status: 500 })
  }
  if (!counted) console.log('Nothing to add for', reference)
  return new Response('ok')
})
