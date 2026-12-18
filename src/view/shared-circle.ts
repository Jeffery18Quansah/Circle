// The data behind the member page: one call to the database function get_shared_circle
// (supabase/migrations/0005_member_reports.sql). No sign-in; the link's token is the only key.
import type { FeeType, Frequency, Member } from '../lib/db'
import type { CollectFees } from '../lib/collect'

export interface SharedCircle {
  circle: {
    name: string
    amount: number
    currency: string
    frequency: Frequency
    startDate: string
    color: string
    currentRound: number
    status: 'active' | 'complete'
    feeType?: FeeType
    feeValue?: number
  }
  members: Member[]                                   // everyone, including people who left
  payments: { round: number; memberId: string; paidAt: number; amount?: number; fine?: number }[]
  payouts: { round: number; memberId: string; amount: number; fee?: number; paidAt: number }[]
  events: { at: number; text: string }[]              // newest first, without proof lines
  reports: { round: number; memberId: string; amount: number }[] // sent by members, not confirmed yet
  collect: CollectFees | null                         // the rates when members can pay online, else null
  updatedAt: number | null                            // when the organizer's phone last sent a change
}

const URL_BASE = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, '')
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/** The token from an address like /v/3f9a…, or ?t=3f9a… */
export function tokenFromAddress() {
  const fromPath = window.location.pathname.match(/\/v\/([a-f0-9]{32})\/?$/)?.[1]
  const fromQuery = new URLSearchParams(window.location.search).get('t')
  const token = fromPath ?? fromQuery
  return token && /^[a-f0-9]{32}$/.test(token) ? token : null
}

/** Calls a database function without signing in. */
async function call(name: string, body: unknown) {
  if (!URL_BASE || !KEY) throw new Error('Not set up')
  return fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const REPORT_PROBLEMS: Record<string, string> = {
  already_reported: 'This round is already reported. Your organizer still has to confirm it.',
  link_inactive: 'This link was turned off. Ask your organizer for a new one.',
  bad_amount: 'Check the amount.',
  too_many: 'Too many reports today. Tell your organizer directly.',
}

/** Tells the organizer a member has paid. It only counts once they confirm it. */
export async function reportPayment(token: string, report: { memberId: string; round: number; amount: number; reference: string }) {
  const response = await call('report_payment', {
    p_token: token, p_member_id: report.memberId, p_round: report.round, p_amount: report.amount, p_reference: report.reference,
  }).catch(() => null)
  if (response?.ok) return
  const problem = (await response?.json().catch(() => null))?.message as string | undefined
  throw new Error(REPORT_PROBLEMS[problem ?? ''] ?? "Couldn't send it. Check your connection and try again.")
}

/** The circle behind a link, or null when the link is wrong, turned off, or its circle was deleted. */
export async function getSharedCircleService(token: string): Promise<SharedCircle | null> {
  const response = await call('get_shared_circle', { p_token: token })
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  const data = (await response.json()) as RawSharedCircle | null
  return data ? normalize(data) : null
}

// ---------- the reply as it arrives (empty fields are null) ----------

interface RawSharedCircle {
  circle: Omit<SharedCircle['circle'], 'feeType' | 'feeValue'> & { feeType?: FeeType | null; feeValue?: number | null }
  members: {
    id: string; name: string; position: number; turns?: number[] | null; joinedRound: number | null; leftRound: number | null
  }[]
  payments: { round: number; memberId: string; paidAt: number; amount: number | null; fine?: number | null }[]
  payouts: { round: number; memberId: string; amount: number; fee?: number | null; paidAt: number }[]
  events: SharedCircle['events']
  reports?: SharedCircle['reports']                   // missing before migration 0005
  collect?: { circlePercent: number | string; paystackPercent: number | string; capMinor: number | null } | null // from 0012
  online?: { round: number; memberId: string; amount: number | string }[] // paid online, not in the organizer's books yet
  updatedAt: string | null
}

/** Turns nulls into missing fields, as the app's own data has them (e.g. "hasn't left" is no leftRound). */
function normalize(raw: RawSharedCircle): SharedCircle {
  return {
    // Older servers (before migration 0004) don't send the new fields at all.
    circle: { ...raw.circle, feeType: raw.circle.feeType ?? undefined, feeValue: raw.circle.feeValue ?? undefined },
    members: raw.members.map((m) => ({
      id: m.id,
      circleId: '',
      name: m.name,
      position: m.position,
      turns: m.turns ?? undefined,
      joinedRound: m.joinedRound ?? undefined,
      leftRound: m.leftRound ?? undefined,
    })),
    payments: withOnline(raw.payments.map((p) => ({ ...p, amount: p.amount ?? undefined, fine: p.fine ?? undefined })), raw),
    payouts: raw.payouts.map((p) => ({ ...p, fee: p.fee ?? undefined })),
    events: raw.events,
    reports: raw.reports ?? [],
    collect: raw.collect
      ? { circlePercent: Number(raw.collect.circlePercent), paystackPercent: Number(raw.collect.paystackPercent), capMinor: raw.collect.capMinor ?? null }
      : null,
    updatedAt: raw.updatedAt ? Date.parse(raw.updatedAt) : null,
  }
}

/**
 * Online payments Paystack confirmed count as paid straight away, before the organizer's phone adds them to its books.
 * A record with no amount already means paid in full, so it stays as it is.
 */
function withOnline(payments: SharedCircle['payments'], raw: RawSharedCircle): SharedCircle['payments'] {
  const out = payments.map((p) => ({ ...p }))
  for (const o of raw.online ?? []) {
    const amount = Number(o.amount)
    const p = out.find((x) => x.round === o.round && x.memberId === o.memberId)
    if (!p) out.push({ round: o.round, memberId: o.memberId, paidAt: Date.now(), amount })
    else if (p.amount !== undefined) p.amount = Math.round((p.amount + amount) * 100) / 100
  }
  return out
}

// ---------- paying online (supabase/functions/collect-start and collect-check) ----------

async function callFunction(name: string, body: unknown) {
  if (!URL_BASE || !KEY) throw new Error('Not set up')
  return fetch(`${URL_BASE}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const PAY_PROBLEMS: Record<string, string> = {
  link_inactive: 'This link was turned off. Ask your organizer for a new one.',
  not_collecting: "Your organizer has turned off paying online. Pay them directly instead.",
  nothing_owed: 'Nothing is owed for that round any more. Reload the page to see the latest.',
  too_much: "That's more than is owed for that round.",
  bad_amount: 'Check the amount. The smallest payment online is GH₵1.',
  already_started: 'A payment for this round is already waiting. Approve it on your phone, or try again in a few minutes.',
  too_many: 'Too many payments started. Try again in an hour.',
  paystack_refused: "Paystack couldn't start the payment. Try again in a moment.",
}

/** Starts a Paystack checkout for one round and goes to it. The server works out the amounts. */
export async function startPayment(token: string, pay: { memberId: string; round: number; amount: number; email?: string }) {
  const response = await callFunction('collect-start', { token, ...pay }).catch(() => null)
  const reply = await response?.json().catch(() => null)
  if (response?.ok && reply?.url) {
    window.location.assign(reply.url)
    return
  }
  throw new Error(PAY_PROBLEMS[reply?.error ?? ''] ?? "Couldn't start the payment. Check your connection and try again.")
}

export type PayResult = 'paid' | 'failed' | 'waiting'

/** After Paystack sends them back: asks until there's an answer, for about a minute. */
export async function waitForMemberPayment(token: string, reference: string, stopped: () => boolean): Promise<PayResult> {
  for (let i = 0; i < 12 && !stopped(); i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 5000))
    const response = await callFunction('collect-check', { token, reference }).catch(() => null)
    const reply = await response?.json().catch(() => null)
    if (reply?.status === 'paid' || reply?.status === 'failed') return reply.status
  }
  return 'waiting'
}

/** The payment Paystack is returning from, if any: ?reference=pay-… on the member link. */
export function paymentReturn() {
  const reference = new URLSearchParams(window.location.search).get('reference')
  return reference && /^pay-[a-f0-9-]{36}$/.test(reference) ? reference : null
}
