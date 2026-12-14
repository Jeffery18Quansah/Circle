import Dexie, { type EntityTable } from 'dexie'

export type Frequency = 'weekly' | 'biweekly' | 'monthly'

export interface Circle {
  id: string
  name: string
  amount: number          // what each member pays per round
  currency: string        // ISO code, e.g. GHS
  frequency: Frequency
  startDate: string       // yyyy-mm-dd of the first collection
  color: string           // theme key (see lib/theme.ts)
  currentRound: number    // 0-based; equals members.length when complete
  status: 'active' | 'complete'
  sample?: boolean        // the demo circle doesn't count toward the free limit
  createdAt: number
}

export interface Member {
  id: string
  circleId: string
  name: string
  phone?: string
  position: number        // payout order, 0-based
  joinedRound?: number    // first round this member pays for; missing means from the start
  leftRound?: number      // set when removed; they stay for history but no longer take part
}

export interface Payment {
  id: string              // `${circleId}:${round}:${memberId}`
  circleId: string
  round: number
  memberId: string
  paidAt: number
  amount?: number         // what was paid; missing on older records, which used the circle's amount
  reference?: string      // mobile money or bank reference, as proof
  hasPhoto?: boolean      // a receipt photo is stored in `photos` under the same id
}

export type EventKind =
  | 'created'
  | 'paid'
  | 'unpaid'
  | 'payout'
  | 'payout-undone'
  | 'edited'
  | 'proof'

// One line in a circle's history. Only ever added, never changed.
export interface CircleEvent {
  id: string
  circleId: string
  at: number
  kind: EventKind
  text: string            // ready to show, e.g. "Ama paid for round 3"
}

// Kept apart from payments so loading a circle stays light.
export interface PaymentPhoto {
  id: string              // same id as the payment
  circleId: string
  dataUrl: string
}

export interface Payout {
  id: string              // `${circleId}:${round}`
  circleId: string
  round: number
  memberId: string
  amount: number
  paidAt: number
}

// A fingerprint of a row as it was when this phone and the cloud last agreed on it (see lib/sync.ts).
export interface SyncedRow {
  id: string              // `${table}:${row id}`
  hash: string
}

export const db = new Dexie('circle') as Dexie & {
  circles: EntityTable<Circle, 'id'>
  members: EntityTable<Member, 'id'>
  payments: EntityTable<Payment, 'id'>
  payouts: EntityTable<Payout, 'id'>
  events: EntityTable<CircleEvent, 'id'>
  photos: EntityTable<PaymentPhoto, 'id'>
  synced: EntityTable<SyncedRow, 'id'>
}

db.version(1).stores({
  circles: 'id, createdAt, status',
  members: 'id, circleId',
  payments: 'id, circleId, [circleId+round]',
  payouts: 'id, circleId',
})

db.version(2).stores({
  events: 'id, circleId, at',
  photos: 'id, circleId',
})

db.version(3).stores({
  synced: 'id',
})
