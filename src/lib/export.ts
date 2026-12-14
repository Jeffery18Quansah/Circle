// A spreadsheet (CSV) of a circle: one row per person per round.
// Opens in Excel, Google Sheets and Numbers, so anyone can check the numbers.
import { dueDate, takesPartIn, toISODay, type Snapshot } from './circle'

/** Quotes a cell when needed, and stops text like "=SUM(...)" from running as a formula. */
function cell(value: string | number) {
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function circleSpreadsheet(s: Snapshot) {
  const c = s.circle
  const lastRound = Math.min(c.currentRound, s.members.length - 1)
  const payments = new Map(s.payments.map((p) => [`${p.round}:${p.memberId}`, p]))
  const names = new Map(s.everyone.map((m) => [m.id, m.name]))

  const rows: (string | number)[][] = [[
    'Round', 'Due date', 'Collects', `Payout (${c.currency})`,
    'Member', 'Status', 'Paid on', `Amount paid (${c.currency})`, 'Reference',
  ]]
  for (let round = 0; round <= lastRound; round++) {
    const payout = s.payouts.find((p) => p.round === round)
    const collects = payout ? names.get(payout.memberId) ?? '' : s.members[round]?.name ?? ''
    for (const m of s.everyone.filter((m) => takesPartIn(m, round))) {
      const paid = payments.get(`${round}:${m.id}`)
      const status = paid ? 'Paid' : round < c.currentRound ? 'Owed' : 'Not yet'
      rows.push([
        round + 1,
        toISODay(dueDate(c, round)),
        collects,
        payout ? payout.amount : '',
        m.name,
        status,
        paid ? toISODay(new Date(paid.paidAt)) : '',
        paid ? paid.amount ?? c.amount : '',
        paid?.reference ?? '',
      ])
    }
  }
  // The BOM tells Excel the file is UTF-8, so names like "Akosua Dàrko" show correctly.
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

export function spreadsheetFileName(name: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'circle'
  return `${slug}-${toISODay(new Date())}.csv`
}
