import { useSyncExternalStore } from 'react'
import type { Circle } from './db'
import { currentUserId, supabase } from './cloud'

/**
 * Pro, paid with Paystack (mobile money or card). One payment adds a month or a year; nothing renews by itself.
 * The server decides who has Pro (supabase/migrations/0006_pro_payments.sql and supabase/functions);
 * the end date is also saved on this phone so Pro works offline.
 * Without Supabase, `npm run dev` just switches Pro on for a month, for testing.
 */

export const FREE_CIRCLE_LIMIT = 1

/** Only running circles count toward the free limit; finished ones and the sample don't. */
export const countsTowardLimit = (c: Circle) => c.status === 'active' && !c.sample

export type Plan = 'monthly' | 'yearly'

// ---------- the saved end date ----------

const KEY = 'circle.proUntil'
const listeners = new Set<() => void>()

/** When Pro ends, in ms. 0 means never had it. */
const readUntil = () => {
  try { return Number(localStorage.getItem(KEY)) || 0 } catch { return 0 }
}

function saveUntil(until: number) {
  try {
    if (until) localStorage.setItem(KEY, String(until))
    else localStorage.removeItem(KEY)
  } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}

/** When Pro ends (ms), or null without Pro. */
export function useProUntil() {
  const until = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    readUntil,
    () => 0,
  )
  return until > Date.now() ? until : null
}

export const usePro = () => useProUntil() !== null

// ---------- keeping it up to date ----------

/** Asks the server when Pro ends. Keeps the saved date when offline. */
export async function refreshPro() {
  if (!supabase) return
  const userId = await currentUserId()
  if (!userId) return
  const { data, error } = await supabase.from('pro_access').select('paid_until').eq('owner_id', userId).maybeSingle()
  if (!error) saveUntil(data ? Date.parse(data.paid_until as string) : 0)
}

/** Call once at startup. */
export function startPro() {
  if (!supabase) return
  supabase.auth.onAuthStateChange((event) => {
    // Supabase asks not to call it from inside this callback, so the work runs a moment later.
    if (event === 'SIGNED_OUT') saveUntil(0)
    else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') setTimeout(refreshPro)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshPro()
  })
}

// ---------- buying ----------

export interface Price { amount: number; currency: string }
export type Prices = Record<Plan, Price>

/** What Pro costs, or null when it can't be bought here (no server, offline, or not set up yet). */
export async function getPrices(): Promise<Prices | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('pro_prices').select('plan, amount_minor, currency')
  if (error) return null
  const price = (plan: Plan) => {
    const row = data.find((p) => p.plan === plan)
    return row && { amount: row.amount_minor / 100, currency: row.currency as string }
  }
  const monthly = price('monthly')
  const yearly = price('yearly')
  return monthly && yearly ? { monthly, yearly } : null
}

/** True when "Start Pro" only switches Pro on locally, for testing. */
export const proTestMode = !supabase && import.meta.env.DEV

/** Goes to Paystack's checkout page. Needs a signed-in account. */
export async function buyPro(plan: Plan): Promise<void> {
  if (proTestMode) return saveUntil(Date.now() + 30 * 86_400_000)
  if (!supabase) throw new Error("Pro isn't available in this version.")
  const { data, error } = await supabase.functions.invoke<{ url: string }>('paystack-start', { body: { plan } })
  if (error || !data?.url) throw new Error("Couldn't open the payment page. Try again in a moment.")
  window.location.assign(data.url)
}

// ---------- coming back from Paystack ----------

/**
 * Paystack returns people to the site's address with ?reference=... on it.
 * Call before the app renders: it turns that into the Pro screen, which then waits for the payment.
 */
export function openPaymentReturn() {
  const reference = new URLSearchParams(window.location.search).get('reference')
  if (!reference || !/^circle-[a-f0-9-]{36}$/.test(reference)) return
  window.history.replaceState(null, '', `/#/pro?payment=${reference}`)
}

export type PaymentResult = 'paid' | 'failed' | 'waiting'

/**
 * Has the server ask Paystack about a payment until there's an answer.
 * Still 'waiting' after about a minute means the person hasn't approved it yet, or Paystack can't be reached.
 */
export async function waitForPayment(reference: string, stopped: () => boolean): Promise<PaymentResult> {
  for (let i = 0; i < 12 && !stopped(); i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 5000))
    const { data } = await supabase!.functions.invoke<{ status: PaymentResult }>('paystack-check', { body: { reference } })
    if (data?.status === 'paid') await refreshPro()
    if (data?.status === 'paid' || data?.status === 'failed') return data.status
  }
  return 'waiting'
}
