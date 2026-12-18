// The organizer's payout account for payments members make online: a Paystack subaccount, so the money goes
// straight to their own mobile money wallet or bank account. Signed-in organizers only.
//   { action: 'banks' }                                  → { banks: [{ code, name, kind }] }
//   { action: 'save', kind, bankCode, accountNumber }    → { accountName, bankName, last4 }   (not confirmed yet)
//   { action: 'confirm' }                                → { ok: true }                         (the name is theirs)
// Secrets: PAYSTACK_SECRET_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { preflight, reply } from '../_shared/http.ts'
import { paystack } from '../_shared/paystack.ts'
import { internationalNumber } from '../_shared/collect.js' // built from src/lib/collect.ts

type Kind = 'momo' | 'bank'
interface Bank { code: string; name: string; kind: Kind }

async function banks(): Promise<Bank[] | null> {
  const [momo, bank] = await Promise.all([
    paystack<{ code: string; name: string; active?: boolean }[]>('/bank?currency=GHS&type=mobile_money&perPage=100'),
    paystack<{ code: string; name: string; active?: boolean }[]>('/bank?currency=GHS&type=ghipss&perPage=100'),
  ])
  if (!momo.ok || !bank.ok) {
    console.error('Paystack would not list banks', momo.status, momo.message, bank.status, bank.message)
    return null
  }
  const list = (rows: { code: string; name: string; active?: boolean }[] | undefined, kind: Kind) =>
    (rows ?? []).filter((b) => b.active !== false && b.code).map((b) => ({ code: String(b.code), name: String(b.name), kind }))
  return [...list(momo.data, 'momo'), ...list(bank.data, 'bank')]
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const { data: { user } } = await admin.auth.getUser(token)
  if (!user) return reply(401, { error: 'sign_in_first' })

  const body = await req.json().catch(() => ({}))

  if (body.action === 'banks') {
    const list = await banks()
    return list ? reply(200, { banks: list }) : reply(502, { error: 'paystack_unavailable' })
  }

  if (body.action === 'confirm') {
    // A change waits in `pending` until now, so money keeps going to the confirmed account until then.
    const { data: row } = await admin.from('collect_accounts').select('pending').eq('owner_id', user.id).maybeSingle()
    const { data, error } = await admin.from('collect_accounts')
      .update({ ...(row?.pending ?? {}), pending: null, confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('owner_id', user.id).select('owner_id')
    if (error) {
      console.error(error)
      return reply(500, { error: 'try_again' })
    }
    return data.length ? reply(200, { ok: true }) : reply(404, { error: 'no_account' })
  }

  if (body.action !== 'save') return reply(400, { error: 'unknown_action' })

  const kind = body.kind as Kind
  const bankCode = String(body.bankCode ?? '')
  const typed = String(body.accountNumber ?? '').replace(/[\s-]/g, '')
  if ((kind !== 'momo' && kind !== 'bank') || !bankCode || bankCode.length > 30) return reply(400, { error: 'bad_account' })

  // Only banks and networks Paystack lists for this kind.
  const list = await banks()
  if (!list) return reply(502, { error: 'paystack_unavailable' })
  const bank = list.find((b) => b.code === bankCode && b.kind === kind)
  if (!bank) return reply(400, { error: 'bad_account' })

  let accountNumber: string
  if (kind === 'momo') {
    // The wallet must be a number this person proved is theirs with a texted code.
    const phone = internationalNumber(typed, 'GHS')
    if (!phone || !/^233\d{9}$/.test(phone)) return reply(400, { error: 'bad_number' })
    const { data: mine } = await admin.from('verified_phones').select('phone').eq('user_id', user.id).eq('phone', phone).maybeSingle()
    if (!mine) return reply(403, { error: 'verify_number_first' })
    accountNumber = `0${phone.slice(3)}` // Paystack takes Ghana wallets in the local form, 0XXXXXXXXX
  } else {
    if (!/^\d{6,20}$/.test(typed)) return reply(400, { error: 'bad_account' })
    accountNumber = typed
  }

  // The name the account is registered to. Paystack may not look it up for every bank or network,
  // so the subaccount's own answer is the fallback; with neither, nothing is saved.
  const resolved = await paystack<{ account_name?: string }>(
    `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
  )

  const { data: existing } = await admin.from('collect_accounts').select('subaccount_code, confirmed_at').eq('owner_id', user.id).maybeSingle()
  // A confirmed account is live: changing it makes a new subaccount, used only once this one is confirmed.
  const live = Boolean(existing?.confirmed_at)
  const businessName = String(user.user_metadata?.name || user.email || 'Circle organizer').slice(0, 100)
  const details = { business_name: businessName, settlement_bank: bankCode, account_number: accountNumber }
  const saved = existing && !live
    ? await paystack<{ subaccount_code?: string; account_name?: string }>(
        `/subaccount/${encodeURIComponent(existing.subaccount_code)}`, { method: 'PUT', body: details })
    : await paystack<{ subaccount_code?: string; account_name?: string }>(
        '/subaccount', { body: { ...details, percentage_charge: 0, description: `Circle payouts for ${user.id}` } })
  if (!saved.ok) {
    console.error('Paystack refused the payout account', saved.status, saved.message)
    return reply(400, { error: 'account_not_accepted', detail: saved.message })
  }

  const subaccountCode = saved.data?.subaccount_code || (live ? undefined : existing?.subaccount_code)
  if (!subaccountCode) return reply(502, { error: 'paystack_unavailable' })
  // Paystack doesn't name every mobile money wallet. The number is already proved to be theirs, so it stands in.
  const found = (resolved.data?.account_name || saved.data?.account_name || '').trim()
  if (!found && kind === 'bank') return reply(400, { error: 'name_not_found' })
  const accountName = found || `${accountNumber.slice(0, 3)} ${accountNumber.slice(3, 6)} ${accountNumber.slice(6)}`

  const account = {
    subaccount_code: subaccountCode, kind, bank_code: bankCode, bank_name: bank.name,
    account_last4: accountNumber.slice(-4), account_name: accountName,
  }
  const { error } = live
    ? await admin.from('collect_accounts').update({ pending: account }).eq('owner_id', user.id)
    : await admin.from('collect_accounts').upsert({ owner_id: user.id, ...account, pending: null, confirmed_at: null, updated_at: new Date().toISOString() })
  if (error) {
    console.error(error)
    return reply(500, { error: 'try_again' })
  }
  return reply(200, { accountName, named: Boolean(found), bankName: bank.name, last4: accountNumber.slice(-4) })
})
