import { db, type Circle, type EventKind, type Frequency, type Member, type Payment, type Payout } from './db'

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

export const dueDate = (c: Circle, round: number) => addPeriods(c.startDate, c.frequency, round)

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
  members: { name: string; phone?: string }[] // already in payout order
}

/** Adds one line to a circle's history. Call it inside a transaction that includes db.events. */
const log = (circleId: string, kind: EventKind, text: string) =>
  db.events.add({ id: uid(), circleId, at: Date.now(), kind, text })

export async function createCircle(input: NewCircleInput, extra: Partial<Circle> = {}) {
  const id = uid()
  await db.transaction('rw', [db.circles, db.members, db.events], async () => {
    await db.circles.add({
      id,
      name: input.name.trim(),
      amount: input.amount,
      currency: input.currency,
      frequency: input.frequency,
      startDate: input.startDate,
      color: input.color,
      currentRound: 0,
      status: 'active',
      createdAt: Date.now(),
      ...extra,
    })
    await db.members.bulkAdd(
      input.members.map((m, i) => ({ id: uid(), circleId: id, name: m.name.trim(), phone: cleanPhone(m.phone), position: i })),
    )
    await log(id, 'created', `Circle started with ${input.members.length} members, ${formatMoney(input.amount, input.currency)} each`)
  })
  return id
}

export const paymentId = (circleId: string, round: number, memberId: string) => `${circleId}:${round}:${memberId}`

/** Marks a member paid for a round, or unpaid if they already were. Returns true when now paid. */
export async function togglePayment(c: Circle, round: number, member: Member) {
  const id = paymentId(c.id, round, member.id)
  return db.transaction('rw', [db.payments, db.photos, db.events], async () => {
    if (await db.payments.get(id)) {
      await db.payments.delete(id)
      await db.photos.delete(id)
      await log(c.id, 'unpaid', `${member.name} marked not paid for round ${round + 1}`)
      return false
    }
    await db.payments.add({ id, circleId: c.id, round, memberId: member.id, paidAt: Date.now(), amount: c.amount })
    await log(c.id, 'paid', `${member.name} paid ${formatMoney(c.amount, c.currency)} for round ${round + 1}`)
    return true
  })
}

/** Marks everyone who hasn't paid yet as paid. Returns the new payment ids, so the change can be undone. */
export async function markAllPaid(c: Circle, round: number, members: Member[]) {
  return db.transaction('rw', [db.payments, db.events], async () => {
    const existing = await db.payments.bulkGet(members.map((m) => paymentId(c.id, round, m.id)))
    const newlyPaid = members.filter((_, i) => !existing[i])
    if (!newlyPaid.length) return []
    const added = newlyPaid.map((m) => ({
      id: paymentId(c.id, round, m.id), circleId: c.id, round, memberId: m.id, paidAt: Date.now(), amount: c.amount,
    }))
    await db.payments.bulkAdd(added)
    await log(c.id, 'paid', `${newlyPaid.map((m) => m.name).join(', ')} marked paid for round ${round + 1}`)
    return added.map((p) => p.id)
  })
}

/** Reverses markAllPaid. */
export async function undoMarkAllPaid(c: Circle, round: number, ids: string[]) {
  if (!ids.length) return
  await db.transaction('rw', [db.payments, db.photos, db.events], async () => {
    await db.payments.bulkDelete(ids)
    await db.photos.bulkDelete(ids)
    await log(c.id, 'unpaid', `Undone: ${ids.length} marked paid for round ${round + 1}`)
  })
}

/** Saves or clears the proof for a payment. Pass photo `null` to remove it, or leave it out to keep it. */
export async function setProof(c: Circle, round: number, member: Member, proof: { reference: string; photo?: string | null }) {
  const id = paymentId(c.id, round, member.id)
  await db.transaction('rw', [db.payments, db.photos, db.events], async () => {
    const payment = await db.payments.get(id)
    if (!payment) throw new Error('Mark them paid first.')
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

/**
 * Records the full pot as paid out for the current round and moves the circle on.
 * Anyone who hasn't paid stays on the Unpaid list for the organizer to chase.
 */
export async function payOut(circle: Circle, recipient: Member, memberCount: number) {
  const round = circle.currentRound
  const amount = circle.amount * memberCount
  await db.transaction('rw', [db.circles, db.payouts, db.events], async () => {
    await db.payouts.put({
      id: `${circle.id}:${round}`,
      circleId: circle.id,
      round,
      memberId: recipient.id,
      amount,
      paidAt: Date.now(),
    })
    const next = round + 1
    await db.circles.update(circle.id, {
      currentRound: next,
      status: next >= memberCount ? 'complete' : 'active',
    })
    await log(circle.id, 'payout', `Paid out ${formatMoney(amount, circle.currency)} to ${recipient.name} for round ${round + 1}`)
  })
  return round + 1 >= memberCount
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
  members: { id: string; name: string; phone?: string }[] // the full payout order; members left out are removed
}

/** One sentence describing what an edit changed, or '' if nothing worth recording did. */
function describeEdit(circle: Circle, current: Member[], edit: CircleEdit) {
  const before = new Map(current.map((m) => [m.id, m]))
  const after = new Set(edit.members.map((m) => m.id))
  const parts: string[] = []

  if (edit.name.trim() !== circle.name) parts.push(`renamed to "${edit.name.trim()}"`)
  if (edit.amount !== circle.amount) {
    parts.push(`amount ${formatMoney(circle.amount, circle.currency)} → ${formatMoney(edit.amount, circle.currency)}`)
  }
  const added = edit.members.filter((m) => !before.has(m.id)).map((m) => m.name.trim())
  if (added.length) parts.push(`added ${added.join(', ')}`)
  const removed = current.filter((m) => !after.has(m.id)).map((m) => m.name)
  if (removed.length) parts.push(`removed ${removed.join(', ')}`)

  const oldOrder = current.filter((m) => after.has(m.id)).map((m) => m.id).join()
  const newOrder = edit.members.filter((m) => before.has(m.id)).map((m) => m.id).join()
  if (oldOrder !== newOrder) parts.push('payout order changed')

  const updated = edit.members.filter((m) => {
    const old = before.get(m.id)
    return old && (old.name !== m.name.trim() || (old.phone ?? '') !== (cleanPhone(m.phone) ?? ''))
  })
  if (updated.length) parts.push(`details updated for ${updated.map((m) => m.name.trim()).join(', ')}`)

  return parts.length ? `Edited: ${parts.join('; ')}` : ''
}

/**
 * Saves the edit screen in one transaction.
 * Removed members are marked as left, so their past payments stay in the history.
 * Anyone who has already collected can't be removed.
 */
export async function updateCircle(circle: Circle, edit: CircleEdit) {
  await db.transaction('rw', [db.circles, db.members, db.events], async () => {
    const current = (await db.members.where('circleId').equals(circle.id).sortBy('position')).filter(isCurrentMember)
    const keep = new Set(edit.members.map((m) => m.id))
    const removed = current.filter((m) => !keep.has(m.id))
    if (removed.some((m) => m.position < circle.currentRound)) {
      throw new Error("People who have already collected can't be removed.")
    }
    const summary = describeEdit(circle, current, edit)
    await db.members.bulkPut(removed.map((m) => ({ ...m, leftRound: circle.currentRound })))

    // Someone added mid-cycle only pays from the current round on.
    const byId = new Map(current.map((m) => [m.id, m]))
    await db.members.bulkPut(
      edit.members.map((m, i) => ({
        ...(byId.get(m.id) ?? { joinedRound: circle.currentRound }),
        id: m.id, circleId: circle.id, name: m.name.trim(), phone: cleanPhone(m.phone), position: i,
      })),
    )
    await db.circles.update(circle.id, { name: edit.name.trim(), amount: edit.amount, color: edit.color })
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

/** Starts a fresh cycle with the same people and order, one period after the last collection. */
export async function startNextCycle(circle: Circle, members: Member[]) {
  const nextStart = toISODay(addPeriods(circle.startDate, circle.frequency, members.length))
  // Not marked as a sample: a new cycle is a real circle and counts toward the free limit.
  return createCircle({
    name: circle.name,
    amount: circle.amount,
    currency: circle.currency,
    frequency: circle.frequency,
    startDate: nextStart,
    color: circle.color,
    members: [...members].sort((a, b) => a.position - b.position),
  })
}

// ---------- reading a circle ----------

export const isCurrentMember = (m: Member) => m.leftRound === undefined

/** Was this member part of the circle in that round? */
export const takesPartIn = (m: Member, round: number) =>
  (m.joinedRound ?? 0) <= round && (m.leftRound === undefined || round < m.leftRound)

export interface Owed { member: Member; round: number }

/** Contributions from finished rounds that were never marked paid (after an early payout). */
export function owedFromEarlierRounds(c: Circle, everyone: Member[], payments: Payment[]): Owed[] {
  const paid = new Set(payments.map((p) => `${p.round}:${p.memberId}`))
  const owed: Owed[] = []
  for (let round = 0; round < c.currentRound; round++) {
    for (const member of everyone) {
      if (takesPartIn(member, round) && !paid.has(`${round}:${member.id}`)) owed.push({ member, round })
    }
  }
  return owed
}

/** Everything a screen needs to show one circle. */
export interface Snapshot {
  circle: Circle
  members: Member[]     // current members, in payout order
  everyone: Member[]    // also people who left, for history
  payments: Payment[]
  payouts: Payout[]
  paidIds: Set<string>  // who has paid this round
  unpaid: Member[]      // who hasn't paid this round (empty once complete)
  owed: Owed[]          // missed payments from earlier rounds
}

export async function loadSnapshot(circle: Circle): Promise<Snapshot> {
  const [everyone, payments, payouts] = await Promise.all([
    db.members.where('circleId').equals(circle.id).sortBy('position'),
    db.payments.where('circleId').equals(circle.id).toArray(),
    db.payouts.where('circleId').equals(circle.id).toArray(),
  ])
  const members = everyone.filter(isCurrentMember)
  const paidIds = new Set(payments.filter((p) => p.round === circle.currentRound).map((p) => p.memberId))
  const unpaid = circle.status === 'complete' ? [] : members.filter((m) => !paidIds.has(m.id))
  return { circle, members, everyone, payments, payouts, paidIds, unpaid, owed: owedFromEarlierRounds(circle, everyone, payments) }
}

/** Every circle, newest first. */
export async function loadAllSnapshots() {
  const circles = await db.circles.orderBy('createdAt').reverse().toArray()
  return Promise.all(circles.map(loadSnapshot))
}

/** A member's own record, ready to send to them. */
export function statementText(s: Snapshot, member: Member) {
  const c = s.circle
  const mine = s.payments.filter((p) => p.memberId === member.id)
  const paidTotal = mine.reduce((sum, p) => sum + (p.amount ?? c.amount), 0)
  const owing = s.owed.filter((o) => o.member.id === member.id)
  const dueNow = s.unpaid.some((m) => m.id === member.id)
  const payout = s.payouts.find((p) => p.memberId === member.id)

  const lines = [
    `*${member.name}, ${c.name}*`,
    `Paid: ${formatMoney(paidTotal, c.currency)} over ${mine.length} ${mine.length === 1 ? 'round' : 'rounds'}`,
  ]
  if (owing.length) {
    lines.push(`Owed: ${formatMoney(owing.length * c.amount, c.currency)} (${owing.map((o) => `round ${o.round + 1}`).join(', ')})`)
  }
  if (dueNow) lines.push(`Due ${formatDay(dueDate(c, c.currentRound))}: ${formatMoney(c.amount, c.currency)}`)
  lines.push(
    payout
      ? `Collected: ${formatMoney(payout.amount, c.currency)} in round ${payout.round + 1}`
      : `Collects: ${formatDay(dueDate(c, member.position))} (round ${member.position + 1})`,
  )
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
  const paid = (round: number, m: Member) => ({ id: paymentId(id, round, m.id), circleId: id, round, memberId: m.id, paidAt: now, amount })
  for (const round of [0, 1]) {
    await db.payments.bulkAdd(members.map((m) => paid(round, m)))
    await db.payouts.add({ id: `${id}:${round}`, circleId: id, round, memberId: members[round].id, amount: amount * members.length, paidAt: now })
  }
  await db.payments.bulkAdd([0, 1, 2, 4, 6].map((i) => paid(2, members[i])))
  return id
}

// ---------- sharing ----------

const owedLine = (owed: Owed[]) =>
  `Owed from earlier rounds: ${owed.map((o) => `${firstName(o.member.name)} (round ${o.round + 1})`).join(', ')}`

export function roundSummaryText(s: Snapshot) {
  const { circle: c, members, paidIds, owed } = s
  const lines = [`*${c.name}*`]
  if (c.status === 'complete') {
    lines.push(`Complete: all ${members.length} members have collected.`)
  } else {
    const recipient = members[c.currentRound]
    const paid = members.filter((m) => paidIds.has(m.id)).map((m) => firstName(m.name))
    const unpaid = s.unpaid.map((m) => firstName(m.name))
    lines.push(
      `Round ${c.currentRound + 1} of ${members.length}: ${formatMoney(c.amount * members.length, c.currency)} to ${recipient ? firstName(recipient.name) : '-'}, ${formatDay(dueDate(c, c.currentRound))}`,
      '',
      `Paid (${paid.length}): ${paid.join(', ') || 'nobody yet'}`,
    )
    lines.push(unpaid.length ? `To pay (${unpaid.length}): ${unpaid.join(', ')}` : 'Everyone has paid. Thank you!')
  }
  if (owed.length) lines.push(owedLine(owed))
  lines.push('', 'Tracked with Circle')
  return lines.join('\n')
}

/** A nudge for everyone who still owes: this round, earlier rounds, or both. */
export function reminderText(c: Circle, unpaid: Member[], owed: Owed[] = []) {
  const names = [...new Set([...unpaid, ...owed.map((o) => o.member)].map((m) => firstName(m.name)))]
  const due = dueDate(c, c.currentRound)
  const lines = [`Hi ${names.join(', ')} 👋`]
  if (unpaid.length) {
    lines.push(`Your ${formatMoney(c.amount, c.currency)} for *${c.name}* is due ${relativeDue(due) === 'today' ? 'today' : formatDay(due)}.`)
  } else {
    lines.push(`A reminder about *${c.name}*.`)
  }
  if (owed.length) lines.push(owedLine(owed))
  lines.push('Thank you!')
  return lines.join('\n')
}

/** A reminder for one person: what's due this round and any earlier rounds they missed. */
export function personalReminderText(s: Snapshot, member: Member) {
  const c = s.circle
  const dueNow = s.unpaid.some((m) => m.id === member.id)
  const missed = s.owed.filter((o) => o.member.id === member.id).map((o) => o.round + 1)
  const lines = [`Hi ${firstName(member.name)} 👋`]
  if (dueNow) {
    const due = dueDate(c, c.currentRound)
    lines.push(`Your ${formatMoney(c.amount, c.currency)} for *${c.name}* is due ${relativeDue(due) === 'today' ? 'today' : formatDay(due)}.`)
  }
  if (missed.length) {
    lines.push(`Still owed from ${missed.length === 1 ? 'round' : 'rounds'} ${missed.join(', ')}: ${formatMoney(missed.length * c.amount, c.currency)}.`)
  }
  lines.push('Thank you!')
  return lines.join('\n')
}
