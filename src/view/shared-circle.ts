// The data behind the member page: one call to the database function get_shared_circle
// (supabase/migrations/0003_member_links.sql). No sign-in; the link's token is the only key.
import type { Frequency, Member } from '../lib/db'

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
  }
  members: Member[]                                   // everyone, including people who left
  payments: { round: number; memberId: string; paidAt: number; amount?: number }[]
  payouts: { round: number; memberId: string; amount: number; paidAt: number }[]
  events: { at: number; text: string }[]              // newest first, without proof lines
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

/** The circle behind a link, or null when the link is wrong, turned off, or its circle was deleted. */
export async function getSharedCircleService(token: string): Promise<SharedCircle | null> {
  if (!URL_BASE || !KEY) throw new Error('Not set up')
  const response = await fetch(`${URL_BASE}/rest/v1/rpc/get_shared_circle`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token }),
  })
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  const data = (await response.json()) as RawSharedCircle | null
  return data ? normalize(data) : null
}

// ---------- the reply as it arrives (empty fields are null) ----------

interface RawSharedCircle {
  circle: SharedCircle['circle']
  members: { id: string; name: string; position: number; joinedRound: number | null; leftRound: number | null }[]
  payments: { round: number; memberId: string; paidAt: number; amount: number | null }[]
  payouts: SharedCircle['payouts']
  events: SharedCircle['events']
  updatedAt: string | null
}

/** Turns nulls into missing fields, as the app's own data has them (e.g. "hasn't left" is no leftRound). */
function normalize(raw: RawSharedCircle): SharedCircle {
  return {
    circle: raw.circle,
    members: raw.members.map((m) => ({
      id: m.id,
      circleId: '',
      name: m.name,
      position: m.position,
      joinedRound: m.joinedRound ?? undefined,
      leftRound: m.leftRound ?? undefined,
    })),
    payments: raw.payments.map((p) => ({ ...p, amount: p.amount ?? undefined })),
    payouts: raw.payouts,
    events: raw.events,
    updatedAt: raw.updatedAt ? Date.parse(raw.updatedAt) : null,
  }
}
