import { db, type Circle, type EventKind, type FeeType, type Frequency, type Member, type Payment, type Payout } from './db'
import {
  FREQUENCY_LABEL, FREQUENCY_UNIT, addPeriods, currencySymbol, daysUntil, dueDate, firstName, formatDay, formatMoney,
  initials, isCurrentMember, relativeDue, takesPartIn, toISODay,
} from './rounds'
import {
  buildLedger, buildTurns, feeFor, payoutSplit, ringBeads, round2, shareCaption, splitOwed, turnName, turnsOf,
  type Due, type Ledger, type Owed, type Turn,
} from './ledger'
import { wordsFor, type Language } from './messages'

export {
  FREQUENCY_LABEL, FREQUENCY_UNIT, addPeriods, currencySymbol, daysUntil, dueDate, firstName, formatDay, formatMoney,
  initials, isCurrentMember, relativeDue, takesPartIn, toISODay,
  buildTurns, feeFor, payoutSplit, ringBeads, round2, shareCaption, splitOwed, turnName, turnsOf,
  type Due, type Ledger, type Owed, type Turn,
}

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)

export const CURRENCIES = [
  { code: 'GHS', label: 'Ghana cedi' },
  { code: 'NGN', label: 'Nigerian naira' },
  { code: 'KES', label: 'Kenyan shilling' },
  { code: 'XOF', label: 'West African CFA' },
  { code: 'ZAR', label: 'South African rand' },
  { code: 'USD', label: 'US dollar' },
  { code: 'GBP', label: 'British pound' },
  { code: 'EUR', label: 'Euro' },
  { code: 'INR', label: 'Indian rupee' },
]


/** Most people a circle can hold. Past this the ring's beads get too small to read. */
export const MAX_MEMBERS = 30


// ---------- phone numbers ----------

/** Country calling codes for currencies used in one country. Shared currencies (XOF, EUR) need a + number. */
const DIAL_CODE: Record<string, string> = {
  GHS: '233', NGN: '234', KES: '254', ZAR: '27', USD: '1', GBP: '44', INR: '91',
}

/** Trims a typed phone number; empty becomes undefined so it isn't stored. */
export const cleanPhone = (phone?: string) => phone?.trim() || undefined

/**
 * The digits WhatsApp needs: country code first, no + or spaces.
 * "024 123 4567" in a GHS circle becomes "233241234567". Returns null when it can't tell the country.
 */
export function whatsappNumber(phone: string | undefined, currency: string) {
  if (!phone) return null
  const trimmed = phone.trim()
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 7) return null
  if (trimmed.startsWith('+')) return digits
  if (digits.startsWith('00')) return digits.slice(2)
  const local = digits.replace(/^0/, '')
  // Local numbers in these countries are at most 10 digits without the 0; longer ones already have a country code.
  if (local.length > 10) return local
  const code = DIAL_CODE[currency]
  return code ? code + local : null
}


// ---------- actions ----------

export interface NewCircleInput {
  name: string
  amount: number
  currency: string
  frequency: Frequency
  startDate: string
  color: string // theme key, see lib/theme.ts
  feeType?: FeeType
  feeValue?: number
  language?: Language
  // Each person with the rounds they collect in. Missing turns means one turn, in list order.
  members: { name: string; phone?: string; turns?: number[] }[]
}

/** Adds one line to a circle's history. Call it inside a transaction that includes db.events. */
const log = (circleId: string, kind: EventKind, text: string) =>
  db.events.add({ id: uid(), circleId, at: Date.now(), kind, text })

/** Saves the fee only when there is one, so circles without a fee stay as they were. */
const feeFields = (feeType?: FeeType, feeValue?: number) =>
  feeType && feeValue && feeValue > 0 ? { feeType, feeValue } : { feeType: undefined, feeValue: undefined }

export async function createCircle(input: NewCircleInput, extra: Partial<Circle> = {}) {
  const id = uid()
  const people = input.members.map((m, i) => ({ ...m, turns: [...(m.turns?.length ? m.turns : [i])].sort((a, b) => a - b) }))
  const slots = new Set(people.flatMap((m) => m.turns)).size
  await db.transaction('rw', [db.circles, db.members, db.events], async () => {
    await db.circles.add({
      id,
      name: input.name.trim(),
      amount: input.amount,
      currency: input.currency,
      frequency: input.frequency,
      startDate: input.startDate,
      color: input.color,
      ...feeFields(input.feeType, input.feeValue),
      ...(input.language ? { language: input.language } : {}),
      currentRound: 0,
      status: 'active',
      createdAt: Date.now(),
      ...extra,
    })
    await db.members.bulkAdd(
      people.map((m) => ({
        id: uid(), circleId: id, name: m.name.trim(), phone: cleanPhone(m.phone), position: m.turns[0],
        // Plain one-slot members keep the old shape.
        ...(m.turns.length === 1 && m.turns[0] === people.indexOf(m) && slots === people.length ? {} : { turns: m.turns }),
      })),
    )
    const slotNote = slots === people.length ? '' : ` in ${slots} slots`
    await log(id, 'created', `Circle started with ${people.length} members${slotNote}, ${formatMoney(input.amount, input.currency)} a slot`)
  })
  return id
}

export const paymentId = (circleId: string, round: number, memberId: string) => `${circleId}:${round}:${memberId}`

/** The ledger as the database has it now. Use inside a transaction that includes members and payments. */
async function currentLedger(c: Circle) {
  const [everyone, payments] = await Promise.all([
    db.members.where('circleId').equals(c.id).toArray(),
    db.payments.where('circleId').equals(c.id).toArray(),
  ])
  return { everyone, ledger: buildLedger(c, everyone, payments) }
}

/** Adds an amount to what someone has paid for a round. */
export async function recordPayment(c: Circle, round: number, member: Member, amount: number) {
  if (!(amount > 0)) return
  const id = paymentId(c.id, round, member.id)
  await db.transaction('rw', [db.members, db.payments, db.events], async () => {
    const { ledger } = await currentLedger(c)
    const d = ledger.due(member, round)
    const row = await db.payments.get(id)
    const paid = round2(d.paid + amount)
    await db.payments.put({ ...(row ?? { id, circleId: c.id, round, memberId: member.id }), paidAt: Date.now(), amount: paid })
    const left = round2(d.due - paid)
    await log(c.id, 'paid', `${member.name} paid ${formatMoney(amount, c.currency)} for round ${round + 1}` +
      (left > 0 ? ` (${formatMoney(left, c.currency)} still to pay)` : ''))
  })
}

/**
 * Records a payment a member reported from their link. Never records more than they owe,
 * in case the organizer already marked them paid. The reference is kept as proof.
 */
export async function acceptReport(c: Circle, round: number, member: Member, amount: number, reference?: string) {
  await db.transaction('rw', [db.members, db.payments, db.photos, db.events], async () => {
    const { ledger } = await currentLedger(c)
    const balance = ledger.due(member, round).balance
    if (balance > 0) await recordPayment(c, round, member, Math.min(amount, balance))
    if (!reference) return
    const row = await db.payments.get(paymentId(c.id, round, member.id))
    if (!row || row.reference?.includes(reference)) return
    await setProof(c, round, member, { reference: [row.reference, reference].filter(Boolean).join(', ') })
  })
}

/** Sets the language a circle's reminders are written in. */
export const setLanguage = (circleId: string, language: Language) => db.circles.update(circleId, { language })

/** Clears what someone paid for a round, with its proof. A fine stays. */
async function clearPayment(c: Circle, round: number, member: Member) {
  const id = paymentId(c.id, round, member.id)
  const row = await db.payments.get(id)
  if (!row) return
  await db.photos.delete(id)
  if (row.fine) {
    await db.payments.put({ ...row, amount: 0, reference: undefined, hasPhoto: undefined })
  } else {
    await db.payments.delete(id)
  }
  await log(c.id, 'unpaid', `${member.name} marked not paid for round ${round + 1}`)
}

/**
 * The quick tap: someone who still owes pays the rest; someone paid in full goes back to not paid.
 * Returns true when they're now paid in full.
 */
export async function togglePayment(c: Circle, round: number, member: Member) {
  const d = await db.transaction('r', [db.members, db.payments], async () => (await currentLedger(c)).ledger.due(member, round))
  if (d.balance <= 0 && d.paid > 0) {
    await db.transaction('rw', [db.payments, db.photos, db.events], () => clearPayment(c, round, member))
    return false
  }
  await recordPayment(c, round, member, d.balance)
  return true
}

/** What a payment row looked like before a bulk change, so the change can be undone. */
export interface PaymentChange { id: string; before?: Payment }

/** Marks everyone who still owes this round as paid in full. Returns what changed, so it can be undone. */
export async function markAllPaid(c: Circle, round: number, members: Member[]): Promise<PaymentChange[]> {
  return db.transaction('rw', [db.members, db.payments, db.events], async () => {
    const { ledger } = await currentLedger(c)
    const owing = members.map((m) => ledger.due(m, round)).filter((d) => d.balance > 0)
    if (!owing.length) return []
    const changes: PaymentChange[] = []
    for (const d of owing) {
      const id = paymentId(c.id, round, d.member.id)
      const before = await db.payments.get(id)
      changes.push({ id, before })
      await db.payments.put({ ...(before ?? { id, circleId: c.id, round, memberId: d.member.id }), paidAt: Date.now(), amount: d.due })
    }
    await log(c.id, 'paid', `${owing.map((d) => d.member.name).join(', ')} marked paid for round ${round + 1}`)
    return changes
  })
}

/** Reverses markAllPaid. */
export async function undoMarkAllPaid(c: Circle, round: number, changes: PaymentChange[]) {
  if (!changes.length) return
  await db.transaction('rw', [db.payments, db.events], async () => {
    for (const ch of changes) {
      if (ch.before) await db.payments.put(ch.before)
      else await db.payments.delete(ch.id)
    }
    await log(c.id, 'unpaid', `Undone: ${changes.length} marked paid for round ${round + 1}`)
  })
}

/** Adds, changes or (with 0) removes a late fine for one person's round. */
export async function setFine(c: Circle, round: number, member: Member, amount: number, note = '') {
  const id = paymentId(c.id, round, member.id)
  await db.transaction('rw', [db.payments, db.events], async () => {
    const row = await db.payments.get(id)
    const fine = amount > 0 ? round2(amount) : undefined
    const fineNote = fine ? note.trim() || undefined : undefined
    if (!row && !fine) return
    const next: Payment = { ...(row ?? { id, circleId: c.id, round, memberId: member.id, paidAt: Date.now(), amount: 0 }), fine, fineNote }
    if (!next.fine && !next.amount && !next.reference && !next.hasPhoto && row?.amount !== undefined) await db.payments.delete(id)
    else await db.payments.put(next)
    await log(c.id, 'edited', fine
      // The reason stays on the payment only: the history is visible on the member page.
      ? `Fine of ${formatMoney(fine, c.currency)} for ${member.name}, round ${round + 1}`
      : `Fine removed for ${member.name}, round ${round + 1}`)
  })
}

/** Saves or clears the proof for a payment. Pass photo `null` to remove it, or leave it out to keep it. */
export async function setProof(c: Circle, round: number, member: Member, proof: { reference: string; photo?: string | null }) {
  const id = paymentId(c.id, round, member.id)
  await db.transaction('rw', [db.payments, db.photos, db.events], async () => {
    const payment = await db.payments.get(id)
    if (!payment || payment.amount === 0) throw new Error('Record a payment first.')
    const reference = proof.reference.trim() || undefined
    let hasPhoto = payment.hasPhoto
    if (proof.photo) {
      await db.photos.put({ id, circleId: c.id, dataUrl: proof.photo })
      hasPhoto = true
    } else if (proof.photo === null) {
      await db.photos.delete(id)
      hasPhoto = undefined
    }
    await db.payments.put({ ...payment, reference, hasPhoto })

    const parts = [reference && `ref ${reference}`, hasPhoto && 'receipt photo'].filter(Boolean)
    await log(c.id, 'proof', parts.length
      ? `Proof for ${member.name}, round ${round + 1}: ${parts.join(', ')}`
      : `Proof removed for ${member.name}, round ${round + 1}`)
  })
}

/** Saves a member's turns, keeping `position` as their first one. */
const withTurns = (m: Member, turns: number[]): Member => {
  const sorted = [...turns].sort((a, b) => a - b)
  return { ...m, turns: sorted, position: sorted[0] }
}

/** Swaps who collects in two rounds that haven't been paid out yet. */
export async function swapTurns(c: Circle, a: number, b: number) {
  if (a === b || a < c.currentRound || b < c.currentRound) throw new Error('Only turns still to come can be swapped.')
  await db.transaction('rw', [db.members, db.payments, db.events], async () => {
    const { everyone, ledger } = await currentLedger(c)
    const ta = ledger.turns.find((t) => t.round === a)
    const tb = ledger.turns.find((t) => t.round === b)
    if (!ta || !tb) throw new Error("That turn doesn't exist.")
    const swap = (t: number) => (t === a ? b : t === b ? a : t)
    const changed = everyone
      .filter((m) => m.leftRound === undefined && turnsOf(m).some((t) => t === a || t === b))
      .map((m) => withTurns(m, turnsOf(m).map(swap)))
    await db.members.bulkPut(changed)
    await log(c.id, 'edited', `Swapped turns: ${turnName(ta)} now collects in round ${b + 1}, ${turnName(tb)} in round ${a + 1}`)
  })
}

/**
 * Records this round's pot as paid out, less the organizer's cut, and moves the circle on.
 * Anyone who hasn't paid stays on the Unpaid list for the organizer to chase.
 * Returns whether the circle is now complete.
 */
export async function payOut(circle: Circle) {
  const round = circle.currentRound
  return db.transaction('rw', [db.circles, db.members, db.payments, db.payouts, db.events], async () => {
    const { ledger } = await currentLedger(circle)
    const turn = ledger.turns[round]
    if (!turn) throw new Error('Nobody collects in this round.')
    const split = payoutSplit(circle, ledger.pot, turn.holders.length)
    await db.payouts.put({
      id: `${circle.id}:${round}`,
      circleId: circle.id,
      round,
      memberId: turn.holders[0].id,
      amount: split.net,
      ...(split.fee ? { fee: split.fee } : {}),
      paidAt: Date.now(),
    })
    const next = round + 1
    const finished = next >= ledger.rounds
    await db.circles.update(circle.id, { currentRound: next, status: finished ? 'complete' : 'active' })
    const each = turn.holders.length > 1 ? `, ${formatMoney(split.each, circle.currency)} each` : ''
    const fee = split.fee ? ` (after ${formatMoney(split.fee, circle.currency)} fee)` : ''
    await log(circle.id, 'payout', `Paid out ${formatMoney(split.net, circle.currency)} to ${turnName(turn)} for round ${round + 1}${each}${fee}`)
    return finished
  })
}

/** Reverses payOut: removes that round's payout and moves the circle back to it. */
export async function undoPayOut(circleId: string, round: number) {
  await db.transaction('rw', [db.circles, db.payouts, db.events], async () => {
    await db.payouts.delete(`${circleId}:${round}`)
    await db.circles.update(circleId, { currentRound: round, status: 'active' })
    await log(circleId, 'payout-undone', `Undone: round ${round + 1} payout`)
  })
}

export interface CircleEdit {
  name: string
  amount: number
  color: string
  feeType?: FeeType
  feeValue?: number
  people: { id: string; name: string; phone?: string }[] // everyone staying; people left out are removed
  turns: string[][]                                       // the full payout order: who holds each turn
}

/** One sentence describing what an edit changed, or '' if nothing worth recording did. */
function describeEdit(circle: Circle, current: Member[], edit: CircleEdit) {
  const before = new Map(current.map((m) => [m.id, m]))
  const after = new Set(edit.people.map((m) => m.id))
  const parts: string[] = []

  if (edit.name.trim() !== circle.name) parts.push(`renamed to "${edit.name.trim()}"`)
  if (edit.amount !== circle.amount) {
    parts.push(`amount ${formatMoney(circle.amount, circle.currency)} → ${formatMoney(edit.amount, circle.currency)}`)
  }
  const oldFee = feeFor(circle, 100)
  const newFee = feeFor({ feeType: edit.feeType, feeValue: edit.feeValue }, 100)
  if (oldFee !== newFee || (circle.feeType ?? '') !== (newFee ? edit.feeType ?? '' : '')) {
    parts.push(newFee ? `organizer's cut set to ${feeLabel({ feeType: edit.feeType, feeValue: edit.feeValue }, circle.currency)}` : "organizer's cut removed")
  }
  const added = edit.people.filter((m) => !before.has(m.id)).map((m) => m.name.trim())
  if (added.length) parts.push(`added ${added.join(', ')}`)
  const removed = current.filter((m) => !after.has(m.id)).map((m) => m.name)
  if (removed.length) parts.push(`removed ${removed.join(', ')}`)

  const oldOrder = JSON.stringify(buildTurns(current).map((t) => t.holders.map((h) => h.id).sort()))
  const newOrder = JSON.stringify(edit.turns.map((t) => [...t].sort()))
  if (oldOrder !== newOrder) parts.push('turns changed')

  const updated = edit.people.filter((m) => {
    const old = before.get(m.id)
    return old && (old.name !== m.name.trim() || (old.phone ?? '') !== (cleanPhone(m.phone) ?? ''))
  })
  if (updated.length) parts.push(`details updated for ${updated.map((m) => m.name.trim()).join(', ')}`)

  return parts.length ? `Edited: ${parts.join('; ')}` : ''
}

/**
 * Saves the edit screen in one transaction.
 * Removed members are marked as left, so their past payments stay in the history.
 * Turns already paid out can't change, and anyone who has already collected can't be removed.
 */
export async function updateCircle(circle: Circle, edit: CircleEdit) {
  await db.transaction('rw', [db.circles, db.members, db.events], async () => {
    const everyone = await db.members.where('circleId').equals(circle.id).toArray()
    const current = everyone.filter(isCurrentMember)
    const turnsNow = buildTurns(everyone)
    for (let r = 0; r < Math.min(circle.currentRound, turnsNow.length); r++) {
      const was = turnsNow[r].holders.map((h) => h.id).sort().join()
      if ((edit.turns[r] ?? []).slice().sort().join() !== was) throw new Error("Turns that were already paid out can't change.")
    }
    const turnsById = new Map<string, number[]>()
    edit.turns.forEach((holders, r) => holders.forEach((id) => turnsById.set(id, [...(turnsById.get(id) ?? []), r])))
    const keep = new Set(edit.people.map((m) => m.id))
    const removed = current.filter((m) => !keep.has(m.id) || !turnsById.has(m.id))
    if (removed.some((m) => turnsOf(m).some((t) => t < circle.currentRound))) {
      throw new Error("People who have already collected can't be removed.")
    }
    const summary = describeEdit(circle, current, edit)
    await db.members.bulkPut(removed.map((m) => ({ ...m, leftRound: circle.currentRound })))

    // Someone added mid-cycle only pays from the current round on.
    const byId = new Map(current.map((m) => [m.id, m]))
    await db.members.bulkPut(
      edit.people.filter((m) => turnsById.has(m.id)).map((m) => withTurns(
        {
          ...(byId.get(m.id) ?? { joinedRound: circle.currentRound, position: 0 }),
          id: m.id, circleId: circle.id, name: m.name.trim(), phone: cleanPhone(m.phone),
        },
        turnsById.get(m.id)!,
      )),
    )
    await db.circles.update(circle.id, {
      name: edit.name.trim(), amount: edit.amount, color: edit.color, ...feeFields(edit.feeType, edit.feeValue),
    })
    if (summary) await log(circle.id, 'edited', summary)
  })
}

export async function deleteCircle(id: string) {
  await db.transaction('rw', [db.circles, db.members, db.payments, db.payouts, db.events, db.photos], async () => {
    await db.circles.delete(id)
    await db.members.where('circleId').equals(id).delete()
    await db.payments.where('circleId').equals(id).delete()
    await db.payouts.where('circleId').equals(id).delete()
    await db.events.where('circleId').equals(id).delete()
    await db.photos.where('circleId').equals(id).delete()
  })
}

/** Starts a fresh cycle with the same people, slots and order, one period after the last collection. */
export async function startNextCycle(s: Snapshot) {
  const { circle, members, ledger } = s
  // Renumber turns from 0, in case someone left and the turns have a gap.
  const order = ledger.turns.map((t) => t.round)
  const nextStart = toISODay(addPeriods(circle.startDate, circle.frequency, ledger.rounds))
  // Not marked as a sample: a new cycle is a real circle and counts toward the free limit.
  return createCircle({
    name: circle.name,
    amount: circle.amount,
    currency: circle.currency,
    frequency: circle.frequency,
    startDate: nextStart,
    color: circle.color,
    feeType: circle.feeType,
    feeValue: circle.feeValue,
    language: circle.language,
    members: [...members]
      .sort((a, b) => a.position - b.position)
      .map((m) => ({ name: m.name, phone: m.phone, turns: turnsOf(m).filter((t) => order.includes(t)).map((t) => order.indexOf(t)) }))
      .filter((m) => m.turns.length > 0),
  })
}

// ---------- reading a circle ----------

/** Everything a screen needs to show one circle. */
export interface Snapshot {
  circle: Circle
  members: Member[]     // current members, in payout order
  everyone: Member[]    // also people who left, for history
  payments: Payment[]
  payouts: Payout[]
  ledger: Ledger        // turns, shares and who owes what
  paidIds: Set<string>  // who has paid in full this round
  unpaid: Member[]      // who still owes something this round (empty once complete)
  owed: Owed[]          // earlier rounds not fully paid
}

export function makeSnapshot(circle: Circle, everyone: Member[], payments: Payment[], payouts: Payout[]): Snapshot {
  const members = everyone.filter(isCurrentMember)
  const ledger = buildLedger(circle, everyone, payments)
  const paidIds = new Set(ledger.thisRound.filter((d) => d.balance <= 0).map((d) => d.member.id))
  const unpaid = ledger.thisRound.filter((d) => d.balance > 0).map((d) => d.member)
  return { circle, members, everyone, payments, payouts, ledger, paidIds, unpaid, owed: ledger.owed }
}

export async function loadSnapshot(circle: Circle): Promise<Snapshot> {
  const [everyone, payments, payouts] = await Promise.all([
    db.members.where('circleId').equals(circle.id).sortBy('position'),
    db.payments.where('circleId').equals(circle.id).toArray(),
    db.payouts.where('circleId').equals(circle.id).toArray(),
  ])
  return makeSnapshot(circle, everyone, payments, payouts)
}

/** Every circle, newest first. */
export async function loadAllSnapshots() {
  const circles = await db.circles.orderBy('createdAt').reverse().toArray()
  return Promise.all(circles.map(loadSnapshot))
}

/** The turn being collected now (the last one once complete). */
export const currentTurn = (s: Snapshot) => s.ledger.turns[Math.min(s.circle.currentRound, s.ledger.rounds - 1)]

/** "GH₵50" or "2.5%" */
export function feeLabel(c: Pick<Circle, 'feeType' | 'feeValue'>, currency: string) {
  if (!c.feeType || !c.feeValue) return ''
  return c.feeType === 'percent' ? `${c.feeValue}%` : formatMoney(c.feeValue, currency)
}

/** What someone still owes this round, or 0. */
export const balanceNow = (s: Snapshot, member: Member) =>
  s.ledger.thisRound.find((d) => d.member.id === member.id)?.balance ?? 0

/** A member's own record, ready to send to them. */
export function statementText(s: Snapshot, member: Member) {
  const c = s.circle
  const mine = s.payments.filter((p) => p.memberId === member.id)
  const paidTotal = round2(mine.reduce((sum, p) => sum + s.ledger.due(member, p.round).paid, 0))
  const owing = s.owed.filter((o) => o.member.id === member.id)
  const dueNow = balanceNow(s, member)
  const myTurns = s.ledger.turns.filter((t) => t.holders.some((h) => h.id === member.id))
  const caption = shareCaption(member, s.ledger.turns, firstName)

  const lines = [
    `*${member.name}, ${c.name}*`,
    ...(caption ? [caption] : []),
    `Paid: ${formatMoney(paidTotal, c.currency)}`,
  ]
  if (owing.length) {
    const total = round2(owing.reduce((sum, o) => sum + o.balance, 0))
    lines.push(`Owed: ${formatMoney(total, c.currency)} (${owing.map((o) => `round ${o.round + 1}`).join(', ')})`)
  }
  if (dueNow > 0) lines.push(`Due ${formatDay(dueDate(c, c.currentRound))}: ${formatMoney(dueNow, c.currency)}`)
  for (const t of myTurns) {
    const payout = s.payouts.find((p) => p.round === t.round)
    lines.push(
      payout
        ? `Collected: ${formatMoney(round2(payout.amount / t.holders.length), c.currency)} in round ${t.round + 1}`
        : `Collects: ${formatDay(dueDate(c, t.round))} (round ${t.round + 1})`,
    )
  }
  lines.push('', 'Tracked with Circle')
  return lines.join('\n')
}

export async function createSampleCircle() {
  const names = ['Ama Mensah', 'Kofi Boateng', 'Esi Owusu', 'Yaw Asante', 'Akosua Darko', 'Kwame Addo', 'Abena Ofori', 'Kojo Tetteh']
  const start = new Date()
  start.setDate(start.getDate() - 12)
  const amount = 200
  const id = await createCircle(
    {
      name: 'Makola traders susu',
      amount,
      currency: 'GHS',
      frequency: 'weekly',
      startDate: toISODay(start),
      color: 'tangerine',
      members: names.map((name) => ({ name })),
    },
    { sample: true, currentRound: 2 },
  )
  const members = await db.members.where('circleId').equals(id).sortBy('position')
  const now = Date.now()
  const paid = (round: number, m: Member, part = amount) =>
    ({ id: paymentId(id, round, m.id), circleId: id, round, memberId: m.id, paidAt: now, amount: part })
  for (const round of [0, 1]) {
    await db.payments.bulkAdd(members.map((m) => paid(round, m)))
    await db.payouts.add({ id: `${id}:${round}`, circleId: id, round, memberId: members[round].id, amount: amount * members.length, paidAt: now })
  }
  // Kojo has paid part of this round, to show how a part payment looks.
  await db.payments.bulkAdd([...[0, 1, 2, 4, 6].map((i) => paid(2, members[i])), paid(2, members[7], 120)])
  return id
}

// ---------- sharing ----------

const owedList = (owed: Owed[], currency: string) =>
  owed.map((o) => `${firstName(o.member.name)} ${formatMoney(o.balance, currency)} (round ${o.round + 1})`).join(', ')

export function roundSummaryText(s: Snapshot) {
  const { circle: c, members, paidIds, owed, ledger } = s
  const lines = [`*${c.name}*`]
  if (c.status === 'complete') {
    lines.push(`Complete: all ${members.length} members have collected.`)
  } else {
    const turn = currentTurn(s)
    const paid = members.filter((m) => paidIds.has(m.id)).map((m) => firstName(m.name))
    const unpaid = s.unpaid.map((m) => {
      const d = ledger.due(m, c.currentRound)
      return d.paid > 0 ? `${firstName(m.name)} (${formatMoney(d.balance, c.currency)} left)` : firstName(m.name)
    })
    lines.push(
      `Round ${c.currentRound + 1} of ${ledger.rounds}: ${formatMoney(ledger.pot, c.currency)} to ${turnName(turn, firstName)}, ${formatDay(dueDate(c, c.currentRound))}`,
      '',
      `Paid (${paid.length}): ${paid.join(', ') || 'nobody yet'}`,
    )
    lines.push(unpaid.length ? `To pay (${unpaid.length}): ${unpaid.join(', ')}` : 'Everyone has paid. Thank you!')
  }
  if (owed.length) lines.push(`Owed from earlier rounds: ${owedList(owed, c.currency)}`)
  lines.push('', 'Tracked with Circle')
  return lines.join('\n')
}

/** A nudge for everyone who still owes: this round, earlier rounds, or both. In the circle's language. */
export function reminderText(s: Snapshot) {
  const { circle: c, unpaid, owed } = s
  const w = wordsFor(c.language)
  const names = [...new Set([...unpaid, ...owed.map((o) => o.member)].map((m) => firstName(m.name)))]
  const lines = [w.hi(names.join(', '))]
  if (unpaid.length) {
    lines.push(w.payAll(c.name))
    for (const m of unpaid) lines.push(`${firstName(m.name)}: ${formatMoney(balanceNow(s, m), c.currency)}`)
    lines.push(whenDue(c))
  } else {
    lines.push(w.about(c.name))
  }
  if (owed.length) lines.push(w.owedAll(owedList(owed, c.currency)))
  lines.push(w.thanksAll)
  return lines.join('\n')
}

/** A reminder for one person: what's due this round and any earlier rounds they haven't finished paying. */
export function personalReminderText(s: Snapshot, member: Member) {
  const c = s.circle
  const w = wordsFor(c.language)
  const dueNow = balanceNow(s, member)
  const missed = s.owed.filter((o) => o.member.id === member.id)
  const lines = [w.hi(firstName(member.name))]
  if (dueNow > 0) lines.push(`${w.pay(formatMoney(dueNow, c.currency), c.name)} ${whenDue(c)}`)
  else lines.push(w.about(c.name))
  if (missed.length) {
    const total = round2(missed.reduce((sum, o) => sum + o.balance, 0))
    lines.push(w.owed(formatMoney(total, c.currency), missed.map((o) => o.round + 1).join(', ')))
  }
  lines.push(w.thanks)
  return lines.join('\n')
}

/** "Due today." or "Due Fri, 18 Dec.", in the circle's language. */
function whenDue(c: Circle) {
  const w = wordsFor(c.language)
  const due = dueDate(c, c.currentRound)
  return daysUntil(due) === 0 ? w.today : w.by(formatDay(due))
}

/** The whole circle on one page, for the group once everyone has collected. */
export function finalStatementText(s: Snapshot) {
  const { circle: c, ledger } = s
  const money = (x: number) => formatMoney(x, c.currency)
  const day = (at: number | Date) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const lines = [
    `*${c.name}: final statement*`,
    `${day(dueDate(c, 0))} to ${day(dueDate(c, ledger.rounds - 1))}, ${ledger.rounds} rounds`,
    '',
    '*Who collected*',
  ]
  for (const t of ledger.turns) {
    const out = s.payouts.find((p) => p.round === t.round)
    const each = out && t.holders.length > 1 ? ` (${money(round2(out.amount / t.holders.length))} each)` : ''
    lines.push(`${t.round + 1}. ${turnName(t)}: ${out ? `${money(out.amount)}${each}, ${day(out.paidAt)}` : '-'}`)
  }
  lines.push('', '*Who paid*')
  for (const m of s.everyone) {
    let paid = 0
    let owes = 0
    for (let round = 0; round < ledger.rounds; round++) {
      if (!takesPartIn(m, round)) continue
      const d = ledger.due(m, round)
      paid += d.paid
      owes += Math.max(d.balance, 0)
    }
    if (paid || owes) lines.push(`${m.name}: ${money(round2(paid))}${owes ? `, still owes ${money(round2(owes))}` : ''}`)
  }
  const fees = round2(s.payouts.reduce((sum, p) => sum + (p.fee ?? 0), 0))
  if (fees) lines.push('', `Organizer's cut: ${money(fees)} in total`)
  lines.push('', s.owed.length ? 'Some payments are still owed.' : 'Everyone has paid in full. Thank you!', '', 'Tracked with Circle')
  return lines.join('\n')
}

// ---------- single changes that can be undone ----------

/** One person's payment row for a round, as it is now (to undo a change later). */
export const getPayment = (c: Circle, round: number, member: Member) => db.payments.get(paymentId(c.id, round, member.id))

/** Puts a payment row back as it was. */
export async function restorePayment(c: Circle, round: number, member: Member, before: Payment | undefined) {
  const id = paymentId(c.id, round, member.id)
  await db.transaction('rw', [db.payments, db.events], async () => {
    if (before) await db.payments.put(before)
    else await db.payments.delete(id)
    await log(c.id, 'unpaid', `Undone: payment change for ${member.name}, round ${round + 1}`)
  })
}

/** Clears what someone paid for a round (a part payment too), with its proof. A fine stays. */
export async function markNotPaid(c: Circle, round: number, member: Member) {
  await db.transaction('rw', [db.payments, db.photos, db.events], () => clearPayment(c, round, member))
}
