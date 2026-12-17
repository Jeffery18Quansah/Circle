// A spreadsheet (CSV) of a circle: one row per person per round.
// Opens in Excel, Google Sheets and Numbers, so anyone can check the numbers.
import { dueDate, takesPartIn, toISODay, turnName, type Snapshot } from './circle'

/** Quotes a cell when needed, and stops text like "=SUM(...)" from running as a formula. */
function cell(value: string | number) {
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function circleSpreadsheet(s: Snapshot) {
  const c = s.circle
  const { ledger } = s
  const lastRound = Math.min(c.currentRound, ledger.rounds - 1)
  const payments = new Map(s.payments.map((p) => [`${p.round}:${p.memberId}`, p]))

  const rows: (string | number)[][] = [[
    'Round', 'Due date', 'Collects', `Payout (${c.currency})`, `Fee (${c.currency})`,
    'Member', 'Status', `Due (${c.currency})`, `Fine (${c.currency})`, `Paid (${c.currency})`, `Still owed (${c.currency})`,
    'Last paid on', 'Reference',
  ]]
  for (let round = 0; round <= lastRound; round++) {
    const payout = s.payouts.find((p) => p.round === round)
    const collects = turnName(ledger.turns[round])
    for (const m of s.everyone.filter((m) => takesPartIn(m, round))) {
      const d = ledger.due(m, round)
      const row = payments.get(`${round}:${m.id}`)
      const status = d.balance <= 0 ? 'Paid' : d.paid > 0 ? 'Part paid' : round < c.currentRound ? 'Owed' : 'Not yet'
      rows.push([
        round + 1,
        toISODay(dueDate(c, round)),
        collects,
        payout ? payout.amount : '',
        payout?.fee ?? '',
        m.name,
        status,
        d.base,
        d.fine || '',
        d.paid,
        Math.max(d.balance, 0),
        row && d.paid > 0 ? toISODay(new Date(row.paidAt)) : '',
        row?.reference ?? '',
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
