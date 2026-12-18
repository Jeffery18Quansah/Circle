import { describe, expect, it } from 'vitest'
import { DEFAULT_FEES, feesFor, payable, payableRounds, validEmail } from './collect'
import type { Member } from './db'

const circle = { amount: 200, currentRound: 1, status: 'active' as const, currency: 'GHS' }
const members: Member[] = ['Ama', 'Kofi', 'Esi'].map((name, i) => ({ id: `m${i}`, circleId: 'c', name, position: i }))

describe('feesFor', () => {
  it('gives the organizer exactly the contribution, and Circle 2%', () => {
    const f = feesFor(20000, DEFAULT_FEES)
    expect(f).toEqual({ amountMinor: 20000, circleMinor: 400, totalMinor: 20806, feeMinor: 806 })
    // What's left for Circle after Paystack's 1.95% of the total is about its 2%.
    expect(f.totalMinor - f.amountMinor - f.totalMinor * 0.0195).toBeGreaterThanOrEqual(399)
  })

  it('never charges a pesewa less than needed, for any amount', () => {
    for (let a = 100; a < 50000; a += 37) {
      const f = feesFor(a, DEFAULT_FEES)
      expect(Number.isInteger(f.totalMinor)).toBe(true)
      expect(f.totalMinor * (1 - 0.0195)).toBeGreaterThanOrEqual(a + f.circleMinor - 1e-6)
      expect((f.totalMinor - 1) * (1 - 0.0195)).toBeLessThan(a + f.circleMinor)
    }
  })

  it("caps Circle's share when a cap is set", () => {
    expect(feesFor(100000, { ...DEFAULT_FEES, capMinor: 1000 }).circleMinor).toBe(1000)
  })
})

describe('payable', () => {
  it('is what someone still owes for a round, in pesewas', () => {
    expect(payable(circle, members, [], [], 'm0', 1)).toBe(20000)
    expect(payable(circle, members, [{ round: 1, memberId: 'm0', amount: 50 }], [], 'm0', 1)).toBe(15000)
  })

  it('takes off online payments the organizer has not recorded yet', () => {
    expect(payable(circle, members, [], [{ round: 1, memberId: 'm0', amount: 150 }], 'm0', 1)).toBe(5000)
    expect(payable(circle, members, [], [{ round: 1, memberId: 'm0', amount: 250 }], 'm0', 1)).toBe(0)
  })

  it('is 0 for a later round, a finished circle, someone not in it, or someone who left', () => {
    expect(payable(circle, members, [], [], 'm0', 2)).toBe(0)
    expect(payable(circle, members, [], [], 'm0', -1)).toBe(0)
    expect(payable({ ...circle, status: 'complete' }, members, [], [], 'm0', 1)).toBe(0)
    expect(payable(circle, members, [], [], 'nobody', 1)).toBe(0)
    const left = members.map((m) => (m.id === 'm2' ? { ...m, leftRound: 1 } : m))
    expect(payable(circle, left, [], [], 'm2', 1)).toBe(0)
    expect(payable(circle, left, [], [], 'm2', 0)).toBe(20000) // still owes from before they left
  })

  it('counts a fine', () => {
    expect(payable(circle, members, [{ round: 0, memberId: 'm1', amount: 200, fine: 10 }], [], 'm1', 0)).toBe(1000)
  })
})

describe('payableRounds', () => {
  it('lists unpaid rounds oldest first, with what is left', () => {
    const paid = [{ round: 0, memberId: 'm0', amount: 200 }]
    expect(payableRounds(circle, members, paid, [], 'm0')).toEqual([{ round: 1, minor: 20000 }])
    expect(payableRounds(circle, members, [], [], 'm1')).toEqual([{ round: 0, minor: 20000 }, { round: 1, minor: 20000 }])
  })
})

describe('validEmail', () => {
  it('accepts ordinary addresses only', () => {
    expect(validEmail('ama@gmail.com')).toBe(true)
    expect(validEmail(' ama@gmail.com ')).toBe(true)
    expect(validEmail('ama@gmail')).toBe(false)
    expect(validEmail('ama gmail.com')).toBe(false)
    expect(validEmail('')).toBe(false)
    expect(validEmail(`${'a'.repeat(200)}@x.com`)).toBe(false)
  })
})
