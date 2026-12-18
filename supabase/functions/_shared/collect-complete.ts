// What happens once Paystack says a member's payment went through: mark it paid once, then tell the
// organizer, and the member too when they've signed in and proved their number.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { initWebPush, sendPushToSubs } from './webpush.ts'
import { formatOnlinePaidPush, formatPaymentReceiptPush } from './push-plan.js' // built from src/lib/push-plan.ts
import { internationalNumber } from './collect.js' // built from src/lib/collect.ts

// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any, any, any>

interface PaidRow {
  reference: string
  owner_id: string | null
  circle_id: string
  member_id: string
  amount_minor: number
  currency: string
}

/** Marks it paid. True when it is paid now (by this call or an earlier one); false when it can't be (wrong amount, unknown). */
export async function completeMemberPayment(db: Db, reference: string, amountMinor: number, currency: string) {
  const { data: row, error } = await db.rpc('complete_member_payment', {
    p_reference: reference, p_amount_minor: amountMinor, p_currency: currency,
  })
  if (error) throw error
  if (row) {
    // Notifications never hold up the answer to Paystack for long, and a failure here doesn't undo the payment.
    await notify(db, row as PaidRow).catch((err) => console.error('Could not send the payment notifications', err))
    return true
  }
  const { data: now } = await db.from('collect_payments').select('status').eq('reference', reference).maybeSingle()
  return now?.status === 'paid' || now?.status === 'recorded'
}

async function notify(db: Db, row: PaidRow) {
  if (!row.owner_id || initWebPush()) return
  const [circleRes, memberRes, prefsRes, subsRes] = await Promise.all([
    db.from('circles').select('name, currency').eq('owner_id', row.owner_id).eq('id', row.circle_id).maybeSingle(),
    db.from('members').select('name, phone').eq('owner_id', row.owner_id).eq('id', row.member_id).maybeSingle(),
    db.from('push_preferences').select('reports').eq('owner_id', row.owner_id).maybeSingle(),
    db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('owner_id', row.owner_id),
  ])
  const circle = circleRes.data
  if (!circle) return
  const amount = row.amount_minor / 100

  if (prefsRes.data?.reports !== false && subsRes.data?.length) {
    await sendPushToSubs(db, subsRes.data, formatOnlinePaidPush({
      circleId: row.circle_id, circleName: circle.name, memberName: memberRes.data?.name ?? 'A member',
      amount, currency: row.currency, reference: row.reference,
    }))
  }

  // The member, on every account that proved this member's number.
  const phone = internationalNumber(memberRes.data?.phone ?? undefined, circle.currency)
  if (phone) {
    const { data: people } = await db.from('verified_phones').select('user_id').eq('phone', phone)
    const others = (people ?? []).map((p) => p.user_id as string).filter((id) => id !== row.owner_id)
    if (others.length) {
      const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('owner_id', others)
      if (subs?.length) {
        await sendPushToSubs(db, subs, formatPaymentReceiptPush({
          circleName: circle.name, amount, currency: row.currency, reference: row.reference,
        }))
      }
    }
  }
  await db.from('collect_payments').update({ notified_at: new Date().toISOString() }).eq('reference', row.reference)
}
