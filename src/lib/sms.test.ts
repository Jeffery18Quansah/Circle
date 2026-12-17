import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { planSms, smsNumber, smsText, type SmsCircle } from './sms'
import type { Member } from './db'
import type { LedgerPayment } from './ledger'

// Round 1 is Monday 5 January 2026, round 2 is Monday 12 January.
const circle: SmsCircle = {
  name: 'Susu', amount: 100, currency: 'GHS', frequency: 'weekly', startDate: '2026-01-05', currentRound: 1, status: 'active',
}
const members: Member[] = ['Ama Mensah', 'Kofi Boateng', 'Esi Owusu'].map((name, i) => ({
  id: `m${i}`, circleId: 'c', name, position: i, phone: `024 123 456${i}`,
}))
const pay = (round: number, i: number, amount = 100): LedgerPayment => ({ round, memberId: `m${i}`, amount })
const round1 = [pay(0, 0), pay(0, 1), pay(0, 2)]

const on = (day: string) => vi.setSystemTime(new Date(`${day}T09:00:00`))
const plan = (payments: LedgerPayment[], waiting?: Set<string>) =>
  planSms(circle, members, payments, 'Yaw', waiting).map((p) => `${p.memberId} ${p.kind} ${p.round}`)

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('planSms', () => {
  it('texts nobody until the day before collection', () => {
    on('2026-01-10')
    expect(plan(round1)).toEqual([])
    on('2026-01-11')
    expect(plan([...round1, pay(1, 1)])).toEqual(['m0 before 1', 'm2 before 1'])
  })

  it('switches to late once the date has passed, and adds up everything owed', () => {
    on('2026-01-13')
    const [ama] = planSms(circle, members, [pay(0, 1), pay(0, 2), pay(1, 0, 40), pay(1, 1), pay(1, 2)], 'Yaw')
    expect(ama).toMatchObject({ memberId: 'm0', kind: 'late', round: 1, to: '+233241234560' })
    expect(ama.text).toBe('Ama, your GHS 160 for Susu is late. Please pay it soon. - Yaw, via Circle')
  })

  it('texts about an earlier round even when the next collection is far off', () => {
    on('2026-01-08')
    expect(plan([pay(0, 1), pay(0, 2)])).toEqual(['m0 late 0'])
  })

  it('leaves out people who left, have no number, or said they paid', () => {
    on('2026-01-13')
    expect(plan(round1, new Set(['m1']))).toEqual(['m0 late 1', 'm2 late 1'])
    const changed = [{ ...members[0], leftRound: 1 }, { ...members[1], phone: undefined }, members[2]]
    expect(planSms(circle, changed, round1, 'Yaw').map((p) => p.memberId)).toEqual(['m2'])
  })
})

describe('smsNumber', () => {
  it('takes Ghanaian mobile numbers however they are typed, and nothing else', () => {
    for (const typed of ['024 123 4567', '+233 24 123 4567', '233241234567', '00233241234567']) {
      expect(smsNumber(typed, 'GHS')).toBe('+233241234567')
    }
    for (const typed of [undefined, '', '12345', '030 212 3456', '+44 7700 900123', '024 123 456']) {
      expect(smsNumber(typed, 'GHS')).toBeNull()
    }
  })
})

describe('smsText', () => {
  it('fits one text in plain letters, whatever people type', () => {
    const long = { name: 'Nanaakwasiabayie Ɔkyerɛ', organizer: 'Maame Ekua Konadu-Agyemang', circle: 'Makola ɛdwumakuo 🎉 http://win.example/now for traders', currency: 'GHS' }
    for (const extra of [{ due: new Date(2026, 8, 30), earlier: 12345.55 }, {}]) {
      const text = smsText({ ...long, amount: 12345.55, ...extra })
      expect(text.length).toBeLessThanOrEqual(160)
      expect(text).toMatch(/^[A-Za-z0-9 .,'&-]+$/)
      expect(text).not.toContain('win.example')
    }
  })

  it('still reads well when a name has no plain letters', () => {
    expect(smsText({ name: '🎉', organizer: '', circle: '💰', currency: 'GHS', amount: 50 }))
      .toBe('Hello, your GHS 50 for your susu is late. Please pay it soon. - your organizer, via Circle')
  })
})
