// Members paying online through Paystack: the fee maths and what someone may pay.
// Pure, so the member page, the app and the server functions all use the same rules.
// The functions get it as supabase/functions/_shared/collect.js (npm run build:functions).
import type { Circle, Member } from './db'
import { buildLedger, type LedgerPayment } from './ledger'
import { takesPartIn } from './rounds'

export { internationalNumber } from './phone'

/** The rates, as the server's collect_settings table has them. Percentages, e.g. 2 for 2%. */
export interface CollectFees {
  circlePercent: number
  paystackPercent: number
  capMinor: number | null // the most Circle takes from one payment, or null for no cap
}

export const DEFAULT_FEES: CollectFees = { circlePercent: 2, paystackPercent: 1.95, capMinor: null }

/** Only circles in cedis: the organizer's Paystack payout is in Ghana. */
export const COLLECT_CURRENCY = 'GHS'

/** The smallest payment online, in pesewas (GH₵1). */
export const MIN_PAYMENT_MINOR = 100

export interface PaymentSplit {
  amountMinor: number // what the organizer receives: the contribution
  circleMinor: number // Circle's share
  totalMinor: number  // what the member pays
  feeMinor: number    // total − amount: Circle's share plus Paystack's fee
}

/**
 * The member pays the contribution plus fees, so the organizer gets exactly the contribution.
 * Paystack takes its percentage from the whole payment, so the total is grossed up to cover it.
 */
export function feesFor(amountMinor: number, fees: CollectFees): PaymentSplit {
  const share = Math.round((amountMinor * fees.circlePercent) / 100)
  const circleMinor = fees.capMinor === null ? share : Math.min(share, fees.capMinor)
  // The small allowance stops float noise (e.g. 20400.000000001) from adding a pesewa.
  const totalMinor = Math.ceil((amountMinor + circleMinor) / (1 - fees.paystackPercent / 100) - 1e-9)
  return { amountMinor, circleMinor, totalMinor, feeMinor: totalMinor - amountMinor }
}

type PayCircle = Pick<Circle, 'amount' | 'currentRound' | 'status'>

/** An online payment Paystack confirmed that the organizer's phone hasn't added to its books yet. */
export interface OnlinePayment { round: number; memberId: string; amount: number }

const toMinor = (x: number) => Math.round(x * 100)

/**
 * What someone can still pay online for a round, in pesewas: what they owe, less online payments
 * not recorded yet. 0 when they owe nothing, or the round isn't one they can pay for.
 */
export function payable(
  c: PayCircle, everyone: Member[], payments: LedgerPayment[], online: OnlinePayment[], memberId: string, round: number,
) {
  const member = everyone.find((m) => m.id === memberId)
  if (!member || !Number.isInteger(round) || round < 0 || round > c.currentRound) return 0
  if (round === c.currentRound && (c.status === 'complete' || member.leftRound !== undefined)) return 0
  if (!takesPartIn(member, round)) return 0
  const balance = buildLedger(c, everyone, payments).due(member, round).balance
  const pending = online.filter((o) => o.memberId === memberId && o.round === round).reduce((sum, o) => sum + toMinor(o.amount), 0)
  return Math.max(0, toMinor(balance) - pending)
}

/** Every round this person can pay for, oldest first. */
export function payableRounds(c: PayCircle, everyone: Member[], payments: LedgerPayment[], online: OnlinePayment[], memberId: string) {
  const rounds: { round: number; minor: number }[] = []
  for (let round = 0; round <= c.currentRound; round++) {
    const minor = payable(c, everyone, payments, online, memberId, round)
    if (minor > 0) rounds.push({ round, minor })
  }
  return rounds
}

/** A plain check that an address could receive mail. Paystack checks it properly. */
export const validEmail = (email: string) => {
  const e = email.trim()
  return e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)
}
