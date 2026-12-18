// Members paying online (organizer side), proved phone numbers, and the groups someone is in.
// The server parts: supabase/migrations/0012_collect_payments.sql and the collect-*, phone-verify functions.
import { useSyncExternalStore } from 'react'
import { db } from './db'
import { currentUserId, supabase } from './cloud'
import { recordOnlinePayment } from './circle'
import { COLLECT_CURRENCY } from './collect'
import { onSynced } from './sync'

export const onlinePaymentsAvailable = supabase !== null

/** Calls a server function as the signed-in person. Throws the function's error code, or 'offline'. */
async function call<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('offline')
  const { data, error } = await supabase.functions.invoke<T>(name, { body })
  if (!error) return data as T
  const context = (error as { context?: Response }).context
  const reply = await context?.json?.().catch(() => null)
  if (context?.status === 404 && !reply) throw new Error('not_deployed')
  throw new Error(reply?.error ?? 'offline')
}

// ---------- proving a phone number ----------

const PHONE_PROBLEMS: Record<string, string> = {
  bad_number: "That doesn't look like a phone number. Include the 0, e.g. 024 123 4567.",
  too_many: 'Too many codes asked for. Try again later.',
  busy: 'Codes are busy right now. Try again tomorrow.',
  sms_unavailable: "Texts can't be sent right now. Try again later.",
  sms_failed: "Couldn't text that number. Check it and try again.",
  wrong_code: "That code isn't right. Check the text and try again.",
  code_expired: 'That code has run out. Send a new one.',
  too_many_tries: 'Too many wrong codes. Send a new one.',
  sign_in_first: 'Sign in first.',
  not_deployed: "This isn't set up on the server yet.",
}
const phoneProblem = (e: Error) => new Error(PHONE_PROBLEMS[e.message] ?? "Couldn't do that. Check your connection and try again.")

/** Texts a code to the number. Returns the number as the server writes it (233…). */
export const sendPhoneCode = (phone: string) =>
  call<{ phone: string }>('phone-verify', { action: 'send', phone }).then((r) => r.phone).catch((e: Error) => { throw phoneProblem(e) })

export const checkPhoneCode = (phone: string, code: string) =>
  call<{ phone: string }>('phone-verify', { action: 'check', phone, code }).then((r) => r.phone).catch((e: Error) => { throw phoneProblem(e) })

/** The numbers this person has proved, as digits with the country code. */
export async function provedPhones(): Promise<string[]> {
  if (!supabase || !(await currentUserId())) return []
  const { data, error } = await supabase.from('verified_phones').select('phone').order('verified_at')
  if (error) throw new Error("Couldn't load your numbers. Check your connection.")
  return data.map((r) => r.phone as string)
}

export async function forgetPhone(phone: string) {
  if (!supabase) return
  const { error } = await supabase.from('verified_phones').delete().eq('phone', phone)
  if (error) throw new Error("Couldn't remove it. Check your connection.")
}

/** 233241234567 → 024 123 4567; other countries keep the +. */
export const showPhone = (phone: string) =>
  phone.startsWith('233') && phone.length === 12
    ? `0${phone.slice(3, 5)} ${phone.slice(5, 8)} ${phone.slice(8)}`
    : `+${phone}`

// ---------- groups you're in ----------

export interface MyGroup {
  name: string
  color: string
  currency: string
  amount: number
  status: 'active' | 'complete'
  memberName: string
  token: string | null // null: the organizer hasn't shared the circle's page
}

/** Circles other organizers run where one of your proved numbers is a member. */
export async function loadMyGroups(): Promise<MyGroup[]> {
  if (!supabase || !(await currentUserId())) return []
  const { data, error } = await supabase.rpc('my_groups')
  if (error) throw new Error("Couldn't load your groups. Check your connection.")
  return ((data ?? []) as (MyGroup & { amount: number | string })[]).map((g) => ({ ...g, amount: Number(g.amount) }))
}

let groups: MyGroup[] = []
const groupListeners = new Set<() => void>()

/** The groups as last loaded, for Home. Kept until sign-out. */
export const useMyGroups = () => useSyncExternalStore(
  (cb) => { groupListeners.add(cb); return () => groupListeners.delete(cb) },
  () => groups,
  () => groups,
)

export async function refreshMyGroups() {
  try {
    groups = await loadMyGroups()
    groupListeners.forEach((l) => l())
  } catch { /* offline: keep what we had */ }
}

// ---------- the organizer's payout account ----------

export interface PayoutAccount {
  kind: 'momo' | 'bank'
  bankName: string
  last4: string
  accountName: string
  confirmed: boolean
}

export interface PayoutBank { code: string; name: string; kind: 'momo' | 'bank' }

const SETUP_PROBLEMS: Record<string, string> = {
  verify_number_first: 'Confirm this number first. We text it a code.',
  bad_number: "That doesn't look like a Ghana mobile number.",
  bad_account: 'Check the account number and the bank.',
  account_not_accepted: "Paystack didn't accept that account. Check the number and the bank or network.",
  name_not_found: "Paystack couldn't find a name for that account. Check the number.",
  paystack_unavailable: "Paystack can't be reached right now. Try again in a moment.",
  sign_in_first: 'Sign in first.',
  not_deployed: "This isn't set up on the server yet.",
}
const setupProblem = (e: Error) => new Error(SETUP_PROBLEMS[e.message] ?? "Couldn't save that. Check your connection and try again.")

export async function loadPayoutAccount(): Promise<PayoutAccount | null> {
  if (!supabase || !(await currentUserId())) return null
  const { data, error } = await supabase.from('collect_accounts')
    .select('kind, bank_name, account_last4, account_name, confirmed_at').maybeSingle()
  if (error) throw new Error("Couldn't check your payout account. Check your connection.")
  return data && {
    kind: data.kind, bankName: data.bank_name, last4: data.account_last4, accountName: data.account_name, confirmed: Boolean(data.confirmed_at),
  }
}

export const listPayoutBanks = () =>
  call<{ banks: PayoutBank[] }>('collect-setup', { action: 'banks' }).then((r) => r.banks).catch((e: Error) => { throw setupProblem(e) })

/** Saves where payments go. Returns the name Paystack has for the account, for the organizer to confirm. */
export const savePayoutAccount = (kind: 'momo' | 'bank', bankCode: string, accountNumber: string) =>
  call<{ accountName: string; named: boolean; bankName: string; last4: string }>('collect-setup', { action: 'save', kind, bankCode, accountNumber })
    .catch((e: Error) => { throw setupProblem(e) })

export const confirmPayoutAccount = () =>
  call<{ ok: true }>('collect-setup', { action: 'confirm' }).catch((e: Error) => { throw setupProblem(e) })

// ---------- which circles take payments online ----------

export const canCollect = (currency: string) => onlinePaymentsAvailable && currency === COLLECT_CURRENCY

export async function isCollecting(circleId: string) {
  if (!supabase) return false
  const { data, error } = await supabase.from('collect_circles').select('enabled').eq('circle_id', circleId).maybeSingle()
  if (error) throw new Error("Couldn't check. Check your connection.")
  return Boolean(data?.enabled)
}

export async function setCollecting(circleId: string, enabled: boolean) {
  if (!supabase) return
  if (!(await currentUserId())) throw new Error('Sign in first.')
  const { error } = await supabase.rpc('set_collecting', { p_circle_id: circleId, p_enabled: enabled })
  if (error?.message.includes('circle_not_synced')) {
    throw new Error("This circle isn't saved online yet. Stay online for a moment, then try again.")
  }
  if (error) throw new Error("Couldn't save that. Check your connection.")
}

// ---------- recording payments members made ----------

let recording: Promise<void> | null = null

/** Adds payments members made online to this phone's books, then marks them recorded on the server. */
export function recordOnlinePayments() {
  recording ??= (async () => {
    if (!supabase || !(await currentUserId())) return
    const { data, error } = await supabase.from('collect_payments')
      .select('reference, circle_id, member_id, round, amount_minor').eq('status', 'paid').order('paid_at')
    if (error) return
    for (const p of data) {
      const [circle, member] = await Promise.all([db.circles.get(p.circle_id), db.members.get(p.member_id)])
      if (!circle || member?.circleId !== circle.id) continue // deleted on this phone, or not here yet: leave it for a phone that has it
      // Into the books first, then tell the server. If the app closes in between, the next check finds it
      // still 'paid' and claims it; recording the same reference twice does nothing.
      await recordOnlinePayment(circle, p.round, member, p.amount_minor / 100, p.reference)
      await supabase.rpc('claim_online_payment', { p_reference: p.reference })
    }
  })().finally(() => { recording = null })
  return recording
}

/** Call once at startup: on sign-in, when the app is reopened, and every minute while it's open. */
export function startOnlinePayments() {
  if (!supabase) return
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      groups = []
      groupListeners.forEach((l) => l())
    } else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
      setTimeout(() => { recordOnlinePayments(); refreshMyGroups() })
    }
  })
  // A payment for a circle that hasn't come down from the cloud yet waits for the sync.
  onSynced(() => { recordOnlinePayments() })
  const ifVisible = () => { if (document.visibilityState === 'visible') recordOnlinePayments() }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshMyGroups() })
  document.addEventListener('visibilitychange', ifVisible)
  setInterval(ifVisible, 60_000)
}
