import { useState } from 'react'
import { currencySymbol, firstName, formatMoney } from '../lib/rounds'
import type { Due } from '../lib/ledger'
import { reportPayment } from './shared-circle'

const inputClass =
  'h-13 w-full rounded-2xl bg-surface px-4 text-[17px] text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-(--t)'

interface ReportFormProps {
  dues: Due[]              // what this person still owes, oldest first
  reported: Set<number>    // rounds already reported and waiting
  currency: string
  token: string
  onReported: () => void
  secondary?: boolean      // paying online is the main action; this one is for paying the organizer directly
}

/** "I've paid": sends the organizer an amount and reference to confirm. */
export function ReportForm({ dues, reported, currency, token, onReported, secondary = false }: ReportFormProps) {
  // state
  const open = dues.filter((d) => !reported.has(d.round))
  const [filling, setFilling] = useState(false)
  const [round, setRound] = useState(open[0]?.round)
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState('')

  // variables
  const waiting = dues.filter((d) => reported.has(d.round))
  const due = open.find((d) => d.round === round) ?? open[0]
  const value = Number(amount)

  // functions
  const pick = (d: Due) => {
    setRound(d.round)
    setAmount(String(d.balance))
    setProblem('')
  }

  const send = () => {
    if (!due || sending) return
    if (!(value > 0)) return setProblem('Enter the amount you paid.')
    if (value > due.balance) return setProblem(`That's more than the ${formatMoney(due.balance, currency)} owed for this round.`)
    setSending(true)
    setProblem('')
    reportPayment(token, { memberId: due.member.id, round: due.round, amount: value, reference })
      .then(() => { setFilling(false); setReference(''); onReported() })
      .catch((e: Error) => setProblem(e.message))
      .finally(() => setSending(false))
  }

  return (
    <div className="mt-4">
      {waiting.length > 0 && (
        <p role="status" className="rounded-2xl bg-(--t-soft) p-4 text-[15px] font-medium">
          Reported for round {waiting.map((d) => d.round + 1).join(', ')}. Your organizer will check and confirm it.
        </p>
      )}

      {due && !filling && (
        <button
          onClick={() => { pick(due); setFilling(true) }}
          className={`mt-3 h-13 w-full rounded-full text-[16px] font-semibold ${secondary ? 'bg-surface text-ink active:bg-line' : 'bg-(--t) text-(--t-on) active:bg-(--t-deep)'}`}
        >
          {secondary ? 'I paid the organizer directly' : "I've paid"}
        </button>
      )}

      {due && filling && (
        <form onSubmit={(e) => { e.preventDefault(); send() }} className="mt-5 space-y-5">
          {open.length > 1 && (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Round">
              {open.map((d) => (
                <button
                  key={d.round} type="button" role="radio" aria-checked={d.round === due.round} onClick={() => pick(d)}
                  className={`h-11 rounded-full px-4 text-[15px] font-semibold ${d.round === due.round ? 'bg-(--t) text-(--t-on)' : 'bg-surface'}`}
                >
                  Round {d.round + 1}
                </button>
              ))}
            </div>
          )}
          <label className="block">
            <span className="mb-2 block text-[15px] font-semibold">Amount ({currencySymbol(currency)})</span>
            <input
              className={`${inputClass} tnum`} inputMode="decimal"
              value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-[15px] font-semibold">Mobile money reference</span>
            <input
              className={inputClass} maxLength={60} autoComplete="off" placeholder="Optional, but it helps"
              value={reference} onChange={(e) => setReference(e.target.value)}
            />
          </label>
          <button
            type="submit" disabled={sending}
            className="h-13 w-full rounded-full bg-(--t) text-[16px] font-semibold text-(--t-on) active:bg-(--t-deep) disabled:opacity-40"
          >
            {sending ? 'Sending…' : `Tell the organizer ${firstName(due.member.name)} paid`}
          </button>
        </form>
      )}

      {problem && <p role="alert" className="mt-3 text-[15px] font-semibold text-late">{problem}</p>}
    </div>
  )
}
