// Who collects when, what each person owes and has paid, and how a payout splits.
// Pure: no database code, so the member page (src/view) uses it too.
//
// A turn is one round's payout. Usually one person holds it; someone with two slots holds two turns,
// and two people can share one turn, each paying and collecting half.
import type { Circle, Member, Payment } from './db'
import { takesPartIn } from './rounds'

export const round2 = (x: number) => Math.round(x * 100) / 100

/** The rounds this person collects in. Older records only have `position`. */
export const turnsOf = (m: Pick<Member, 'turns' | 'position'>) => (m.turns?.length ? m.turns : [m.position])

/** Still holds this turn: removed people keep their old turns on record, but someone else has them now. */
const holds = (m: Member, round: number) =>
  turnsOf(m).includes(round) && (m.leftRound === undefined || round < m.leftRound)

export interface Turn { round: number; holders: Member[] }

/** Every turn in payout order, with the people who collect in it. */
export function buildTurns(everyone: Member[]): Turn[] {
  const rounds = [...new Set(everyone.flatMap((m) => turnsOf(m).filter((t) => holds(m, t))))].sort((a, b) => a - b)
  return rounds.map((round) => ({ round, holders: everyone.filter((m) => holds(m, round)) }))
}

/** How many slots' worth someone pays each round: 1, 2 for two slots, ½ for a shared slot. */
export function shareOf(memberId: string, turns: Turn[]) {
  let share = 0
  for (const t of turns) if (t.holders.some((h) => h.id === memberId)) share += 1 / t.holders.length
  return share
}

/**
 * Share for someone who has left: worked out from the turns they held, counting only people who left with them
 * (a shared pair removed together still pays half each for the rounds they were in).
 */
function leftShare(m: Member, everyone: Member[]) {
  let share = 0
  for (const t of turnsOf(m)) {
    const together = everyone.filter((o) => o.leftRound === m.leftRound && turnsOf(o).includes(t)).length
    share += 1 / Math.max(together, 1)
  }
  return share
}

/** One person's contribution in one round. balance > 0 means they still owe. */
export interface Due {
  member: Member
  round: number
  base: number    // their share of the contribution
  fine: number
  due: number     // base + fine
  paid: number
  balance: number
}

export interface Ledger {
  turns: Turn[]
  rounds: number                 // rounds in the cycle: one per turn
  pot: number                    // collected each round, before the organizer's cut
  shares: Map<string, number>
  due(member: Member, round: number): Due
  thisRound: Due[]               // current members, this round (empty once complete)
  owed: Due[]                    // earlier rounds not fully paid
}

/** The parts of a payment the ledger needs (the member page gets only these). */
export type LedgerPayment = Pick<Payment, 'round' | 'memberId' | 'amount' | 'fine'>

export function buildLedger(
  c: Pick<Circle, 'amount' | 'currentRound' | 'status'>, everyone: Member[], payments: LedgerPayment[],
): Ledger {
  const turns = buildTurns(everyone)
  const shares = new Map(
    everyone.map((m) => [m.id, m.leftRound === undefined ? shareOf(m.id, turns) : leftShare(m, everyone)]),
  )
  const byKey = new Map(payments.map((p) => [`${p.round}:${p.memberId}`, p]))

  const due = (member: Member, round: number): Due => {
    const base = takesPartIn(member, round) ? round2(c.amount * (shares.get(member.id) ?? 1)) : 0
    const p = byKey.get(`${round}:${member.id}`)
    const fine = p?.fine ?? 0
    // An older record with no amount was a plain "paid" mark: paid in full.
    const paid = p ? (p.amount ?? base) : 0
    return { member, round, base, fine, due: round2(base + fine), paid, balance: round2(base + fine - paid) }
  }

  const owed: Due[] = []
  for (let round = 0; round < c.currentRound; round++) {
    for (const m of everyone) {
      if (!takesPartIn(m, round)) continue
      const d = due(m, round)
      if (d.balance > 0) owed.push(d)
    }
  }

  const current = everyone.filter((m) => m.leftRound === undefined)
  const thisRound = c.status === 'complete'
    ? []
    : current.filter((m) => takesPartIn(m, c.currentRound)).map((m) => due(m, c.currentRound))

  return { turns, rounds: turns.length, pot: round2(c.amount * turns.length), shares, due, thisRound, owed }
}

/**
 * Earlier rounds still owed by people who have already collected, and by people who haven't.
 * The first group is the real risk to a circle: they've had their money.
 */
export function splitOwed(ledger: Pick<Ledger, 'turns' | 'owed'>, currentRound: number) {
  const collected = new Set(ledger.turns.filter((t) => t.round < currentRound).flatMap((t) => t.holders.map((h) => h.id)))
  return {
    collected: ledger.owed.filter((o) => collected.has(o.member.id)),
    waiting: ledger.owed.filter((o) => !collected.has(o.member.id)),
  }
}

/** The organizer's cut from one payout. Never more than the pot. */
export function feeFor(c: Pick<Circle, 'feeType' | 'feeValue'>, pot: number) {
  if (!c.feeType || !c.feeValue || c.feeValue <= 0) return 0
  const fee = c.feeType === 'percent' ? (pot * c.feeValue) / 100 : c.feeValue
  return round2(Math.min(fee, pot))
}

/** What a payout comes to: the fee off the top, then split evenly between the turn's holders. */
export function payoutSplit(c: Pick<Circle, 'feeType' | 'feeValue'>, pot: number, holders: number) {
  const fee = feeFor(c, pot)
  const net = round2(pot - fee)
  return { fee, net, each: round2(net / Math.max(holders, 1)) }
}

/** "Ama", "Ama & Kofi" */
export const turnName = (t: Turn | undefined, short: (name: string) => string = (n) => n) =>
  t ? t.holders.map((h) => short(h.name)).join(' & ') : '-'

/** "2 slots", "Shares with Kofi", or '' for one plain slot. */
export function shareCaption(member: Member, turns: Turn[], short: (name: string) => string = (n) => n) {
  const mine = turns.filter((t) => t.holders.some((h) => h.id === member.id))
  if (mine.length > 1) return `${mine.length} slots`
  const partner = mine[0]?.holders.find((h) => h.id !== member.id)
  return partner ? `Shares a slot with ${short(partner.name)}` : ''
}

/** An earlier round someone hasn't finished paying. */
export type Owed = Due

/**
 * The ring shows one bead per turn. A bead is filled once everyone holding it has paid in full,
 * and a shared turn is labelled with both first names ("Ama Kofi" → "AK").
 */
export function ringBeads(turns: Turn[], paidIds: Set<string>) {
  const beads = turns.map((t) => ({
    id: `turn-${t.round}`,
    name: t.holders.length > 1 ? t.holders.map((h) => h.name.trim().split(/\s+/)[0]).join(' ') : t.holders[0]?.name ?? '',
    position: t.round,
  }))
  const paid = new Set(turns.filter((t) => t.holders.every((h) => paidIds.has(h.id))).map((t) => `turn-${t.round}`))
  return { beads, paid }
}
