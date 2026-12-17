// The data behind the member page: one call to the database function get_shared_circle
// (supabase/migrations/0005_member_reports.sql). No sign-in; the link's token is the only key.
import type { FeeType, Frequency, Member } from '../lib/db'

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
    payments: raw.payments.map((p) => ({ ...p, amount: p.amount ?? undefined, fine: p.fine ?? undefined })),
    payouts: raw.payouts.map((p) => ({ ...p, fee: p.fee ?? undefined })),
    events: raw.events,
    reports: raw.reports ?? [],
    updatedAt: raw.updatedAt ? Date.parse(raw.updatedAt) : null,
  }
}
