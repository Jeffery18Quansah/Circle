import { describe, expect, it } from 'vitest'
import type { Member, Payment } from './db'
import { buildLedger, buildTurns, feeFor, payoutSplit, shareOf, turnsOf } from './ledger'

const person = (id: string, position: number, extra: Partial<Member> = {}): Member =>
  ({ id, circleId: 'c', name: id.toUpperCase(), position, ...extra })

const pay = (round: number, memberId: string, extra: Partial<Payment> = {}): Payment =>
  ({ id: `c:${round}:${memberId}`, circleId: 'c', round, memberId, paidAt: 1, ...extra })

const circle = (extra = {}) => ({ amount: 200, currentRound: 0, status: 'active' as const, ...extra })

describe('ledger', () => {
  it('legacy circle', () => {
    const everyone = [person('a', 0), person('b', 1), person('c', 2)]
    // Old rows: one with no amount, one with the full amount.
    const l = buildLedger(circle({ currentRound: 1 }), everyone, [pay(0, 'a'), pay(0, 'b', { amount: 200 }), pay(1, 'a', { amount: 200 })])
    expect(l.rounds).toBe(3)
    expect(l.pot).toBe(600)
    expect(turnsOf(everyone[2])).toEqual([2])
    expect(l.owed.map((d) => [d.member.id, d.round, d.balance])).toEqual([['c', 0, 200]])
    expect(l.thisRound.filter((d) => d.balance > 0).map((d) => d.member.id)).toEqual(['b', 'c'])
    expect(l.due(everyone[0], 0)).toMatchObject({ base: 200, fine: 0, due: 200, paid: 200, balance: 0 })
  })

  it('two-slot pays double and holds two turns', () => {
    const everyone = [person('a', 0, { turns: [0, 2] }), person('b', 1)]
    const l = buildLedger(circle(), everyone, [])
    expect(l.rounds).toBe(3)
    expect(l.pot).toBe(600)
    expect(l.shares.get('a')).toBe(2)
    expect(l.due(everyone[0], 0).due).toBe(400)
    expect(buildTurns(everyone).map((t) => t.holders.map((h) => h.id))).toEqual([['a'], ['b'], ['a']])
  })

  it('shared turn halves', () => {
    const everyone = [person('a', 0, { turns: [0] }), person('b', 0, { turns: [0] }), person('c', 1)]
    const turns = buildTurns(everyone)
    expect(turns).toHaveLength(2)
    expect(shareOf('a', turns)).toBe(0.5)
    const l = buildLedger(circle(), everyone, [])
    expect(l.pot).toBe(400)
    expect(l.due(everyone[1], 0).due).toBe(100)
  })

  it('part payment balance', () => {
    const everyone = [person('a', 0), person('b', 1)]
    const l = buildLedger(circle(), everyone, [pay(0, 'a', { amount: 120 })])
    expect(l.due(everyone[0], 0)).toMatchObject({ paid: 120, balance: 80 })
    expect(l.thisRound.find((d) => d.member.id === 'a')?.balance).toBe(80)
  })

  it('fine without payment', () => {
    const everyone = [person('a', 0), person('b', 1)]
    const l = buildLedger(circle(), everyone, [pay(0, 'a', { amount: 0, fine: 20 })])
    expect(l.due(everyone[0], 0)).toMatchObject({ base: 200, fine: 20, due: 220, paid: 0, balance: 220 })
  })

  it('fixed and percent fee', () => {
    expect(feeFor({}, 1600)).toBe(0)
    expect(feeFor({ feeType: 'fixed', feeValue: 50 }, 1600)).toBe(50)
    expect(feeFor({ feeType: 'percent', feeValue: 2.5 }, 1600)).toBe(40)
    expect(feeFor({ feeType: 'fixed', feeValue: 5000 }, 1600)).toBe(1600) // never more than the pot
  })

  it('shared payout split', () => {
    expect(payoutSplit({ feeType: 'percent', feeValue: 5 }, 1000, 2)).toEqual({ fee: 50, net: 950, each: 475 })
    expect(payoutSplit({}, 999, 2)).toEqual({ fee: 0, net: 999, each: 499.5 })
  })

  it('left member turns ignored', () => {
    // d was removed in round 1 before their turn (3); a joined in their place.
    const everyone = [person('a', 0), person('b', 1), person('c', 2), person('d', 3, { leftRound: 1 }), person('e', 3, { joinedRound: 1 })]
    const l = buildLedger(circle({ currentRound: 1 }), everyone, [])
    expect(l.rounds).toBe(4)
    expect(buildTurns(everyone)[3].holders.map((h) => h.id)).toEqual(['e'])
    expect(l.owed.map((d) => d.member.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(l.thisRound.map((d) => d.member.id)).toEqual(['a', 'b', 'c', 'e'])
  })
})
