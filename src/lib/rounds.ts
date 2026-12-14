// Pure helpers for rounds, dates, money and names. No database code, so the member page
// (src/view) can use them too. lib/circle.ts re-exports them for the organizer app.
import type { Circle, Frequency, Member, Payment } from './db'

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
}
export const FREQUENCY_UNIT: Record<Frequency, string> = {
  weekly: 'week',
  biweekly: 'fortnight',
  monthly: 'month',
}

export function formatMoney(amount: number, currency: string) {
  const whole = Number.isInteger(amount)
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(amount)
  } catch {
    return `${currency} ${amount.toLocaleString()}`
  }
}

export function currencySymbol(currency: string) {
  return formatMoney(0, currency).replace(/[\d.,\s]/g, '') || currency
}

const parseDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const toISODay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function addPeriods(iso: string, freq: Frequency, n: number) {
  const d = parseDay(iso)
  if (freq === 'weekly') d.setDate(d.getDate() + 7 * n)
  else if (freq === 'biweekly') d.setDate(d.getDate() + 14 * n)
  else {
    // Keep the same day of the month, but use the last day when the month is shorter
    // (31 Jan -> 28 Feb -> 31 Mar), instead of letting the date spill into the next month.
    const day = d.getDate()
    d.setDate(1)
    d.setMonth(d.getMonth() + n)
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(day, lastDay))
  }
  return d
}

export const dueDate = (c: Pick<Circle, 'startDate' | 'frequency'>, round: number) => addPeriods(c.startDate, c.frequency, round)

export const formatDay = (d: Date) =>
  d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

/** Whole days from today until d (negative = in the past). */
export function daysUntil(d: Date) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const t = new Date(d)
  t.setHours(0, 0, 0, 0)
  return Math.round((t.getTime() - today.getTime()) / 86_400_000)
}

export function relativeDue(d: Date) {
  const n = daysUntil(d)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n > 1) return `in ${n} days`
  if (n === -1) return '1 day late'
  return `${-n} days late`
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 1) return words[0].slice(0, 2).replace(/^./, (c) => c.toUpperCase())
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('')
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0]

export const isCurrentMember = (m: Member) => m.leftRound === undefined

/** Was this member part of the circle in that round? */
export const takesPartIn = (m: Member, round: number) =>
  (m.joinedRound ?? 0) <= round && (m.leftRound === undefined || round < m.leftRound)

export interface Owed { member: Member; round: number }

/** Contributions from finished rounds that were never marked paid (after an early payout). */
export function owedFromEarlierRounds(
  c: Pick<Circle, 'currentRound'>, everyone: Member[], payments: Pick<Payment, 'round' | 'memberId'>[],
): Owed[] {
  const paid = new Set(payments.map((p) => `${p.round}:${p.memberId}`))
  const owed: Owed[] = []
  for (let round = 0; round < c.currentRound; round++) {
    for (const member of everyone) {
      if (takesPartIn(member, round) && !paid.has(`${round}:${member.id}`)) owed.push({ member, round })
    }
  }
  return owed
}
