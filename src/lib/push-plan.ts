// Organizer push notification planner: which notifications should go out today, and what they say.
// Pure logic (no DOM or DB): bundled into supabase/functions/_shared/push-plan.js via `npm run build:functions`.
import type { Circle, Member } from './db'
import { buildLedger, turnName, type LedgerPayment } from './ledger'
import { daysUntil, dueDate, firstName, formatMoney, toISODay } from './rounds'

export type PushKind = 'due_soon' | 'due_today' | 'overdue' | 'payout_ready'

export interface PushPrefs {
  reminders: boolean
  reports: boolean
  payouts: boolean
}

export interface PlannedPush {
  circleId: string
  round: number
  kind: PushKind
  title: string
  body: string
  url: string
  tag: string
}

export type PushCircle = Pick<
  Circle,
  'id' | 'name' | 'amount' | 'currency' | 'frequency' | 'startDate' | 'currentRound' | 'status' | 'sample' | 'feeType' | 'feeValue'
>

/** Today's date ('YYYY-MM-DD') in a time zone such as 'Africa/Accra'. Falls back to the runtime's own date. */
export function todayIn(timezone?: string | null, now = new Date()) {
  if (timezone) {
    try {
      // en-CA formats as YYYY-MM-DD.
      return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
    } catch { /* unknown zone: fall through */ }
  }
  return toISODay(now)
}

const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/** Planned scheduled notifications for one circle. `today` is the organizer's date (see todayIn). */
export function planPushNotifications(
  circle: PushCircle,
  everyone: Member[],
  payments: LedgerPayment[],
  payoutRounds: Set<number>,
  prefs: PushPrefs,
  today?: string,
): PlannedPush[] {
  if (circle.status !== 'active' || circle.sample) return []

  const ledger = buildLedger(circle, everyone, payments)
  const round = circle.currentRound
  const unpaidCount = ledger.thisRound.filter((d) => d.balance > 0).length
  const totalMembers = ledger.thisRound.length
  const due = dueDate(circle, round)
  const days = today ? dayNumber(toISODay(due)) - dayNumber(today) : daysUntil(due)
  const url = `/#/c/${circle.id}`
  const planned: PlannedPush[] = []

  // Payout nudge: on or after collection day, everyone has paid, but the payout isn't recorded yet.
  // Not sent earlier: paying in early is normal, and the payout happens on the day.
  if (prefs.payouts && totalMembers > 0 && unpaidCount === 0 && days <= 0 && !payoutRounds.has(round)) {
    const recipient = turnName(ledger.turns[round], firstName) || 'the recipient'
    planned.push({
      circleId: circle.id,
      round,
      kind: 'payout_ready',
      title: `${circle.name}: time to pay out`,
      body: `Everyone has paid. Give ${recipient} ${formatMoney(ledger.pot, circle.currency)}, then record the payout.`,
      url,
      tag: `payout:${circle.id}:${round}`,
    })
  }

  // Collection reminders: day before, day of, or overdue while people still owe.
  if (prefs.reminders && unpaidCount > 0) {
    const people = unpaidCount === 1 ? '1 person' : `${unpaidCount} people`
    if (days === 1) {
      planned.push({
        circleId: circle.id,
        round,
        kind: 'due_soon',
        title: `${circle.name} due tomorrow`,
        body: `${people} still to pay for round ${round + 1}.`,
        url,
        tag: `due:${circle.id}:${round}:soon`,
      })
    } else if (days === 0) {
      planned.push({
        circleId: circle.id,
        round,
        kind: 'due_today',
        title: `${circle.name} due today`,
        body: `${people} still to pay for round ${round + 1}.`,
        url,
        tag: `due:${circle.id}:${round}:today`,
      })
    } else if (days < 0) {
      planned.push({
        circleId: circle.id,
        round,
        kind: 'overdue',
        title: `${circle.name} is overdue`,
        body: `${people} haven’t paid yet for round ${round + 1}.`,
        url,
        tag: `due:${circle.id}:${round}:overdue`,
      })
    }
  }

  return planned
}

/** Notification copy when a member submits "I've paid" on the shared member page. */
export function formatReportPush(opts: {
  circleId: string
  circleName: string
  memberName: string
  amount: number
  currency: string
  reportId: string
}) {
  const who = firstName(opts.memberName) || 'A member'
  return {
    title: `${who} reported a payment`,
    body: `${formatMoney(opts.amount, opts.currency)} for ${opts.circleName} — tap to confirm.`,
    url: `/#/c/${opts.circleId}`,
    tag: `report:${opts.reportId}`,
  }
}

/** To the organizer: a member paid online, and it's on its way to their account. */
export function formatOnlinePaidPush(opts: {
  circleId: string
  circleName: string
  memberName: string
  amount: number
  currency: string
  reference: string
}) {
  const who = firstName(opts.memberName) || 'A member'
  return {
    title: `${who} paid online`,
    body: `${formatMoney(opts.amount, opts.currency)} for ${opts.circleName}. It's recorded for you, and paid to your account.`,
    url: `/#/c/${opts.circleId}`,
    tag: `online:${opts.reference}`,
  }
}

/** To the member who paid, when they've signed in and proved their number. */
export function formatPaymentReceiptPush(opts: { circleName: string; amount: number; currency: string; reference: string }) {
  return {
    title: 'Payment received',
    body: `Your ${formatMoney(opts.amount, opts.currency)} for ${opts.circleName} went through.`,
    url: '/#/groups',
    tag: `receipt:${opts.reference}`,
  }
}
