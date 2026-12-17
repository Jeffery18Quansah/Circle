// SMS reminders: who gets an automatic text today, and what every text says.
// No database or browser code: the app shows the example from here, and the server sends from the same rules.
//
// The server uses a built copy, supabase/functions/_shared/sms.js. After changing this file, or ledger, rounds
// or phone, run `npm run build:functions` (a test fails if you forget) and deploy the functions again.
import type { Circle, Member } from './db'
import { buildLedger, round2, type LedgerPayment } from './ledger'
import { internationalNumber } from './phone'
import { daysUntil, dueDate, firstName } from './rounds'

/** 'before' goes out the day before collection (or on the day), 'late' once the date has passed. */
export type SmsKind = 'before' | 'late'

export interface PlannedSms {
  memberId: string
  round: number // with kind and member, makes sure nobody gets the same reminder twice
  kind: SmsKind
  to: string
  text: string
}

export type SmsCircle = Pick<Circle, 'name' | 'amount' | 'currency' | 'frequency' | 'startDate' | 'currentRound' | 'status'>

/** "+233241234567" for a Ghanaian mobile number, otherwise null. Texts abroad cost many times more. */
export function smsNumber(phone: string | undefined, currency: string) {
  const digits = internationalNumber(phone, currency)
  return digits && /^233[25]\d{8}$/.test(digits) ? `+${digits}` : null
}

/** Everyone to text today. People whose "I've paid" is waiting for the organizer are left alone. */
export function planSms(
  circle: SmsCircle, everyone: Member[], payments: LedgerPayment[], organizer: string, waiting: Set<string> = new Set(),
): PlannedSms[] {
  const ledger = buildLedger(circle, everyone, payments)
  const due = dueDate(circle, circle.currentRound)
  const days = daysUntil(due)
  const planned: PlannedSms[] = []

  for (const m of everyone) {
    if (m.leftRound !== undefined || waiting.has(m.id)) continue
    const to = smsNumber(m.phone, circle.currency)
    if (!to) continue

    const now = Math.max(ledger.thisRound.find((d) => d.member.id === m.id)?.balance ?? 0, 0)
    const missed = ledger.owed.filter((o) => o.member.id === m.id && daysUntil(dueDate(circle, o.round)) < 0)
    const earlier = round2(missed.reduce((sum, o) => sum + o.balance, 0))
    const message = { name: m.name, organizer, circle: circle.name, currency: circle.currency }

    if (now > 0 && days < 0) {
      planned.push({ memberId: m.id, round: circle.currentRound, kind: 'late', to, text: smsText({ ...message, amount: round2(now + earlier) }) })
    } else if (now > 0 && days <= 1) {
      planned.push({ memberId: m.id, round: circle.currentRound, kind: 'before', to, text: smsText({ ...message, amount: now, due, earlier }) })
    } else if (earlier > 0) {
      planned.push({ memberId: m.id, round: Math.max(...missed.map((o) => o.round)), kind: 'late', to, text: smsText({ ...message, amount: earlier }) })
    }
  }
  return planned
}

/**
 * The text for one person when the organizer taps Send SMS: everything they owe, however far off the date is.
 * Or why there isn't one.
 */
export function remindSms(
  circle: SmsCircle, everyone: Member[], payments: LedgerPayment[], organizer: string, memberId: string,
): { to: string; text: string; round: number } | 'not_owing' | 'no_number' {
  const m = everyone.find((x) => x.id === memberId)
  if (!m) return 'not_owing'
  const ledger = buildLedger(circle, everyone, payments)
  const now = Math.max(ledger.thisRound.find((d) => d.member.id === m.id)?.balance ?? 0, 0)
  const missed = ledger.owed.filter((o) => o.member.id === m.id)
  const earlier = round2(missed.reduce((sum, o) => sum + o.balance, 0))
  if (now + earlier <= 0) return 'not_owing'
  const to = smsNumber(m.phone, circle.currency)
  if (!to) return 'no_number'

  const round = now > 0 ? circle.currentRound : Math.max(...missed.map((o) => o.round))
  const due = dueDate(circle, round)
  const message = { name: m.name, organizer, circle: circle.name, currency: circle.currency }
  const text = daysUntil(due) < 0 ? smsText({ ...message, amount: round2(now + earlier) })
    : now > 0 ? smsText({ ...message, amount: now, due, earlier })
    : smsText({ ...message, amount: earlier, due }) // the pot was paid out early, so its date is still ahead
  return { to, text, round }
}

// ---------- wording ----------

interface SmsText {
  name: string
  organizer: string
  circle: string
  currency: string
  amount: number
  due?: Date        // missing means it's already late
  earlier?: number  // still owed from earlier rounds
}

/**
 * Always fits one 160-character text. Letters like ɛ and signs like ₵ would cut that to 70 and double the price,
 * so this is English in plain letters, with "GHS" for the currency.
 */
export function smsText({ name, organizer, circle, currency, amount, due, earlier = 0 }: SmsText) {
  const money = (x: number) => `${currency} ${Number.isInteger(x) ? x : x.toFixed(2)}`
  const who = plain(firstName(name), 14) || 'Hello'
  const group = plain(circle, 24) || 'your susu'
  const from = plain(organizer, 18) || 'your organizer'
  const ask = due
    ? `${who}, please pay ${money(amount)} for ${group} by ${smsDay(due)}.${earlier > 0 ? ` You also owe ${money(earlier)} from before.` : ''}`
    : `${who}, your ${money(amount)} for ${group} is late. Please pay it soon.`
  return `${ask} - ${from}, via Circle`
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const smsDay = (d: Date) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`

const LETTERS: Record<string, string> = { ɛ: 'e', Ɛ: 'E', ɔ: 'o', Ɔ: 'O', ŋ: 'n', Ŋ: 'N', ƒ: 'f', Ƒ: 'F', ɖ: 'd', Ɖ: 'D', ɣ: 'g', Ɣ: 'G', ʋ: 'v', Ʋ: 'V' }

/** Plain letters, digits and a few marks. No dots or slashes, so a name can't carry a link. */
function plain(text: string, max: number) {
  return text
    .replace(/[ɛƐɔƆŋŊƒƑɖƉɣƔʋƲ]/g, (l) => LETTERS[l])
    .normalize('NFD')
    .replace(/[^A-Za-z0-9 '&-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim()
}
