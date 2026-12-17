import { describe, expect, it } from 'vitest'
import { finalStatementText, makeSnapshot, personalReminderText, reminderText, splitOwed } from './circle'
import type { Circle, Member, Payment } from './db'
import { LANGUAGES } from './messages'

const circle: Circle = {
  id: 'c', name: 'Susu', amount: 100, currency: 'GHS', frequency: 'weekly', startDate: '2026-01-05',
  color: 'cobalt', currentRound: 1, status: 'active', createdAt: 0,
}
const members: Member[] = ['Ama Mensah', 'Kofi Boateng', 'Esi Owusu'].map((name, i) => ({ id: `m${i}`, circleId: 'c', name, position: i }))
const pay = (round: number, i: number, amount = 100): Payment =>
  ({ id: `${round}:${i}`, circleId: 'c', round, memberId: `m${i}`, paidAt: Date.UTC(2026, 0, 5), amount })

// Round 1 went to Ama, who hasn't paid for it. Esi paid half.
const s = makeSnapshot(circle, members, [pay(0, 1), pay(0, 2, 50)], [
  { id: 'c:0', circleId: 'c', round: 0, memberId: 'm0', amount: 300, paidAt: Date.UTC(2026, 0, 5) },
])

describe('splitOwed', () => {
  it('separates people who already collected from people who are just late', () => {
    const { collected, waiting } = splitOwed(s.ledger, circle.currentRound)
    expect(collected.map((o) => [o.member.name, o.balance])).toEqual([['Ama Mensah', 100]])
    expect(waiting.map((o) => [o.member.name, o.balance])).toEqual([['Esi Owusu', 50]])
  })
})

describe('reminders', () => {
  it('say who, how much and for which circle in every language', () => {
    for (const language of LANGUAGES) {
      const inLanguage = { ...s, circle: { ...circle, language } }
      const one = personalReminderText(inLanguage, members[2])
      for (const part of ['Esi', '100', '*Susu*', '50', 'round 1']) expect(one).toContain(part)
      const all = reminderText(inLanguage)
      for (const part of ['Ama', 'Kofi', 'Esi', '*Susu*']) expect(all).toContain(part)
    }
  })

  it('use English for circles with no language', () => {
    expect(personalReminderText(s, members[1])).toMatch(/^Hi Kofi/)
  })
})

describe('finalStatementText', () => {
  it('lists every payout, what each person paid, and what is still owed', () => {
    const all = [0, 1, 2].flatMap((r) => [0, 1, 2].map((i) => pay(r, i, r === 2 && i === 0 ? 40 : 100)))
    const done = makeSnapshot({ ...circle, currentRound: 3, status: 'complete' }, members, all, [0, 1, 2].map((r) => (
      { id: `c:${r}`, circleId: 'c', round: r, memberId: `m${r}`, amount: 290, fee: 10, paidAt: Date.UTC(2026, 0, 5 + 7 * r) }
    )))
    const text = finalStatementText(done)
    expect(text).toMatch(/1\. Ama Mensah: .*290/)
    expect(text).toMatch(/Ama Mensah: .*240, still owes .*60/)
    expect(text).toMatch(/Kofi Boateng: .*300\n/)
    expect(text).toMatch(/Organizer's cut: .*30 in total/)
  })
})
