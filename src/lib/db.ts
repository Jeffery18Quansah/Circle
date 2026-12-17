import Dexie, { type EntityTable } from 'dexie'
import type { Language } from './messages'

export type Frequency = 'weekly' | 'biweekly' | 'monthly'

export interface Circle {
  id: string
  name: string
  amount: number          // what each member pays per round
  currency: string        // ISO code, e.g. GHS
  frequency: Frequency
  startDate: string       // yyyy-mm-dd of the first collection
  color: string           // theme key (see lib/theme.ts)
  currentRound: number    // 0-based; equals the number of turns when complete
  status: 'active' | 'complete'
  sample?: boolean        // the demo circle doesn't count toward the free limit
  feeType?: FeeType       // the organizer's cut, taken from each payout; missing means none
  feeValue?: number       // an amount, or a percentage of the pot
  language?: Language     // what reminders are written in; missing means English
  createdAt: number
}

export type FeeType = 'fixed' | 'percent'

export interface Member {
  id: string
  circleId: string
  name: string
  phone?: string
  position: number        // payout order, 0-based; always their first turn
  turns?: number[]        // rounds they collect in, sorted; missing means [position]. Two people on one turn share it.
  joinedRound?: number    // first round this member pays for; missing means from the start
  leftRound?: number      // set when removed; they stay for history but no longer take part
}

export interface Payment {
  id: string              // `${circleId}:${round}:${memberId}`
  circleId: string
  round: number
  memberId: string
  paidAt: number          // when they last paid something
  amount?: number         // paid so far for this round; missing on older records, which means paid in full
  fine?: number           // a late fine the organizer added; it adds to what's due this round
  fineNote?: string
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
  amount: number          // what the recipients got, after the fee
  fee?: number            // the organizer's cut from this payout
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
