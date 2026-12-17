// A demo circle for trying the app during development. Only loaded from Home's DEV-only button,
// so it isn't part of production builds.
import { db, type Member } from './db'
import { createCircle, paymentId, toISODay } from './circle'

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
