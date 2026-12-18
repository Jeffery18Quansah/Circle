// A member pays their contribution from the member page. No sign-in: the link's token is the key.
// Every amount comes from the circle's online copy; the browser only asks for a round and how much of it to pay.
//   { token, memberId, round, amount, email? } → { url }  (Paystack's checkout page)
// Secrets: PAYSTACK_SECRET_KEY, SITE_URL.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { preflight, reply } from '../_shared/http.ts'
import { paystack } from '../_shared/paystack.ts'
import { loadCircle } from '../_shared/circle-data.ts'
import { completeMemberPayment } from '../_shared/collect-complete.ts'
import { COLLECT_CURRENCY, MIN_PAYMENT_MINOR, feesFor, payable, validEmail } from '../_shared/collect.js' // built from src/lib/collect.ts

// How long a checkout page is treated as still open.
const OPEN_FOR_MS = 30 * 60_000

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()
  const site = Deno.env.get('SITE_URL')?.replace(/\/+$/, '')
  if (!site || !Deno.env.get('PAYSTACK_SECRET_KEY')) {
    console.error('PAYSTACK_SECRET_KEY or SITE_URL is not set')
    return reply(500, { error: 'not_set_up' })
  }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const body = await req.json().catch(() => ({}))
  const token = String(body.token ?? '')
  const memberId = String(body.memberId ?? '')
  const round = Number(body.round)
  const asked = Math.round(Number(body.amount) * 100)
  if (!/^[a-f0-9]{32}$/.test(token) || !memberId || !Number.isInteger(round)) return reply(400, { error: 'bad_request' })
  if (!Number.isFinite(asked) || asked < MIN_PAYMENT_MINOR) return reply(400, { error: 'bad_amount' })

  const { data: link } = await db.from('share_links').select('owner_id, circle_id')
    .eq('token', token).is('revoked_at', null).maybeSingle()
  if (!link) return reply(404, { error: 'link_inactive' })
  const owner = link.owner_id as string
  const circleId = link.circle_id as string

  const [{ data: fees }, { data: account }] = await Promise.all([
    db.rpc('collect_fees', { p_owner: owner, p_circle_id: circleId }),
    db.from('collect_accounts').select('subaccount_code').eq('owner_id', owner).not('confirmed_at', 'is', null).maybeSingle(),
  ])
  if (!fees || !account) return reply(403, { error: 'not_collecting' })

  // An earlier checkout for the same round that's still open: if Paystack says it was paid, count it.
  // Paystack calls a checkout that's open but not paid yet 'abandoned' too, so a recent one is reused
  // (same amount) or blocks a new one: otherwise both pages could be paid. Older ones are closed.
  const { data: open } = await db.from('collect_payments').select('reference, total_minor, amount_minor, currency, created_at, checkout_url')
    .eq('owner_id', owner).eq('circle_id', circleId).eq('member_id', memberId).eq('round', round).eq('status', 'started')
  for (const old of open ?? []) {
    const check = await paystack<{ status: string; amount: number; currency: string }>(`/transaction/verify/${encodeURIComponent(old.reference)}`)
    const status = check.data?.status
    if (check.ok && status === 'success') {
      await completeMemberPayment(db, old.reference, check.data!.amount, check.data!.currency)
    } else if (check.ok && status === 'abandoned' && Date.now() - Date.parse(old.created_at) < OPEN_FOR_MS) {
      if (old.amount_minor === asked && old.checkout_url) return reply(200, { url: old.checkout_url, reference: old.reference })
      return reply(409, { error: 'already_started' })
    } else if ((check.ok && ['abandoned', 'failed', 'reversed'].includes(status ?? '')) || check.status === 400 || check.status === 404) {
      // Paystack has no payment coming for it (400/404: the checkout was never opened).
      await db.from('collect_payments').update({ status: 'abandoned' }).eq('reference', old.reference).eq('status', 'started')
    } else if (check.ok) {
      // Still going, e.g. a mobile money prompt waiting on their phone. Starting another could charge twice.
      return reply(409, { error: 'already_started' })
    } else {
      return reply(502, { error: 'try_again' })
    }
  }

  // Anyone with the link can start checkouts, so keep it to a sensible number.
  const { count } = await db.from('collect_payments').select('reference', { count: 'exact', head: true })
    .eq('owner_id', owner).eq('circle_id', circleId).gt('created_at', new Date(Date.now() - 3_600_000).toISOString())
  if ((count ?? 0) >= 60) return reply(429, { error: 'too_many' })

  const data = await loadCircle(db, owner, circleId)
  if (!data || data.circle.currency !== COLLECT_CURRENCY) return reply(403, { error: 'not_collecting' })
  const { data: online } = await db.rpc('unrecorded_online', { p_owner: owner, p_circle_id: circleId })
  const most = payable(data.circle, data.members, data.payments, online ?? [], memberId, round)
  if (most <= 0) return reply(409, { error: 'nothing_owed' })
  if (asked > most) return reply(400, { error: 'too_much', most: most / 100 })

  const split = feesFor(asked, fees)
  const reference = `pay-${crypto.randomUUID()}`
  const { error: saveError } = await db.from('collect_payments').insert({
    reference, owner_id: owner, circle_id: circleId, member_id: memberId, round,
    amount_minor: split.amountMinor, circle_minor: split.circleMinor, total_minor: split.totalMinor, currency: COLLECT_CURRENCY,
  })
  if (saveError) {
    // Two taps at once: the other one is starting a checkout for this round already.
    if (saveError.code === '23505') return reply(409, { error: 'already_started' })
    console.error(saveError)
    return reply(500, { error: 'try_again' })
  }

  // Paystack needs an email. A member's own gets them Paystack's receipt; otherwise an address that receives nothing.
  const email = typeof body.email === 'string' && validEmail(body.email)
    ? body.email.trim()
    : `member-${reference.slice(4, 12)}@pay.circle.boronlabs.app`
  const member = data.members.find((m) => m.id === memberId)
  const page = `${site}/v/${token}`
  const started = await paystack<{ authorization_url: string }>('/transaction/initialize', {
    body: {
      email,
      amount: split.totalMinor,
      currency: COLLECT_CURRENCY,
      reference,
      subaccount: account.subaccount_code,
      transaction_charge: split.feeMinor, // to Circle's account; the subaccount gets exactly the contribution
      channels: ['mobile_money', 'card'],
      callback_url: page, // Paystack adds ?reference=...
      metadata: {
        cancel_action: page,
        custom_fields: [
          { display_name: 'Circle', variable_name: 'circle', value: data.circle.name },
          { display_name: 'Member', variable_name: 'member', value: member?.name ?? memberId },
          { display_name: 'Round', variable_name: 'round', value: String(round + 1) },
        ],
      },
    },
  })
  if (!started.ok || !started.data?.authorization_url) {
    console.error('Paystack refused the checkout', started.status, started.message)
    await db.from('collect_payments').update({ status: 'abandoned' }).eq('reference', reference)
    return reply(502, { error: 'paystack_refused' })
  }
  await db.from('collect_payments').update({ checkout_url: started.data.authorization_url }).eq('reference', reference)
  return reply(200, { url: started.data.authorization_url, reference })
})
