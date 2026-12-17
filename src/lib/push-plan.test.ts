import { describe, expect, it } from 'vitest'
import { formatReportPush, planPushNotifications, todayIn, type PushCircle, type PushPrefs } from './push-plan'
import { toISODay } from './rounds'
import type { Member } from './db'

const allOn: PushPrefs = { reminders: true, reports: true, payouts: true }

const dayOffset = (offset: number) => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return toISODay(d)
}

const members: Member[] = [
  { id: 'm1', circleId: 'c1', name: 'Ama Mensah', position: 0 },
  { id: 'm2', circleId: 'c1', name: 'Kofi Boateng', position: 1 },
]

const makeCircle = (overrides: Partial<PushCircle> = {}): PushCircle => ({
  id: 'c1',
  name: 'Makola susu',
  amount: 200,
  currency: 'GHS',
  frequency: 'weekly',
  startDate: dayOffset(0),
  currentRound: 0,
  status: 'active',
  ...overrides,
})

describe('planPushNotifications', () => {
  it('plans due_soon the day before collection when members are unpaid', () => {
    const res = planPushNotifications(makeCircle({ startDate: dayOffset(1) }), members, [], new Set(), allOn)
    expect(res).toHaveLength(1)
    expect(res[0].kind).toBe('due_soon')
    expect(res[0].title).toContain('due tomorrow')
    expect(res[0].body).toContain('2 people')
  })

  it('plans due_today on collection day', () => {
    const res = planPushNotifications(makeCircle({ startDate: dayOffset(0) }), members, [{ round: 0, memberId: 'm1', amount: 200 }], new Set(), allOn)
    expect(res).toHaveLength(1)
    expect(res[0].kind).toBe('due_today')
    expect(res[0].body).toContain('1 person')
  })

  it('plans overdue after collection day', () => {
    const res = planPushNotifications(makeCircle({ startDate: dayOffset(-2) }), members, [], new Set(), allOn)
    expect(res).toHaveLength(1)
    expect(res[0].kind).toBe('overdue')
  })

  it('plans payout_ready when everyone has paid and payout is not recorded', () => {
    const paid = [
      { round: 0, memberId: 'm1', amount: 200 },
      { round: 0, memberId: 'm2', amount: 200 },
    ]
    const res = planPushNotifications(makeCircle(), members, paid, new Set(), allOn)
    expect(res).toHaveLength(1)
    expect(res[0].kind).toBe('payout_ready')
    expect(res[0].body).toContain('Ama')
  })

  it('skips payout_ready once payout is recorded', () => {
    const paid = [
      { round: 0, memberId: 'm1', amount: 200 },
      { round: 0, memberId: 'm2', amount: 200 },
    ]
    const res = planPushNotifications(makeCircle(), members, paid, new Set([0]), allOn)
    expect(res).toHaveLength(0)
  })

  it('skips payout_ready before collection day (early payers)', () => {
    const paid = [
      { round: 0, memberId: 'm1', amount: 200 },
      { round: 0, memberId: 'm2', amount: 200 },
    ]
    const res = planPushNotifications(makeCircle({ startDate: dayOffset(3) }), members, paid, new Set(), allOn)
    expect(res).toHaveLength(0)
  })

  it('uses the organizer\'s date when given one', () => {
    // Due 2030-01-10. Organizer's today is 2030-01-09 -> due tomorrow, whatever the server clock says.
    const res = planPushNotifications(makeCircle({ startDate: '2030-01-10' }), members, [], new Set(), allOn, '2030-01-09')
    expect(res.map((r) => r.kind)).toEqual(['due_soon'])
    const late = planPushNotifications(makeCircle({ startDate: '2030-01-10' }), members, [], new Set(), allOn, '2030-01-12')
    expect(late.map((r) => r.kind)).toEqual(['overdue'])
  })

  it('todayIn reads the date in a time zone', () => {
    const instant = new Date('2030-01-09T23:30:00Z')
    expect(todayIn('Africa/Accra', instant)).toBe('2030-01-09')
    expect(todayIn('Asia/Tokyo', instant)).toBe('2030-01-10')
    expect(todayIn('America/New_York', instant)).toBe('2030-01-09')
    expect(todayIn('Not/AZone', instant)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('respects user preferences and ignores completed or sample circles', () => {
    const off: PushPrefs = { reminders: false, reports: false, payouts: false }
    expect(planPushNotifications(makeCircle(), members, [], new Set(), off)).toHaveLength(0)
    expect(planPushNotifications(makeCircle({ status: 'complete' }), members, [], new Set(), allOn)).toHaveLength(0)
    expect(planPushNotifications(makeCircle({ sample: true }), members, [], new Set(), allOn)).toHaveLength(0)
  })

  it('formats member payment report notifications', () => {
    const n = formatReportPush({
      circleId: 'c1',
      circleName: 'Makola susu',
      memberName: 'Ama Mensah',
      amount: 200,
      currency: 'GHS',
      reportId: 'r1',
    })
    expect(n.title).toBe('Ama reported a payment')
    expect(n.body).toContain('Makola susu')
    expect(n.url).toBe('/#/c/c1')
    expect(n.tag).toBe('report:r1')
  })
})
