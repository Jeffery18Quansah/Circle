import { useState } from 'react'
import { LegalLink } from '../components/Legal'
import { Smartphone } from 'lucide-react'
import type { Member } from '../lib/db'
import { MIN_PAYMENT_MINOR, feesFor, payableRounds, validEmail, type CollectFees } from '../lib/collect'
import { currencySymbol, formatMoney } from '../lib/rounds'
import { startPayment, type SharedCircle } from './shared-circle'

const inputClass =
  'h-13 w-full rounded-2xl bg-surface px-4 text-[17px] text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-(--t)'

const EMAIL_KEY = 'circle.receiptEmail'
const savedEmail = () => { try { return localStorage.getItem(EMAIL_KEY) ?? '' } catch { return '' } }

interface PayFormProps { data: SharedCircle; member: Member; fees: CollectFees; token: string }

/** Pay a round's contribution online, by mobile money or card, through Paystack. */
export function PayForm({ data, member, fees, token }: PayFormProps) {
  // state
  const rounds = payableRounds(data.circle, data.members, data.payments, [], member.id)
  const [open, setOpen] = useState(false)
  const [round, setRound] = useState(rounds[0]?.round)
  const [amount, setAmount] = useState('')
  const [email, setEmail] = useState(savedEmail)
  const [showFees, setShowFees] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  // variables
  const currency = data.circle.currency
  const money = (minor: number) => formatMoney(minor / 100, currency)
  const due = rounds.find((r) => r.round === round) ?? rounds[0]
  const minor = Math.round(Number(amount) * 100)
  const valid = due && Number.isFinite(minor) && minor >= MIN_PAYMENT_MINOR && minor <= due.minor
  const split = valid ? feesFor(minor, fees) : null
  const emailOk = !email.trim() || validEmail(email)

  if (!due) return null

  // functions
  const pick = (r: { round: number; minor: number }) => {
    setRound(r.round)
    setAmount(String(r.minor / 100))
    setProblem('')
  }

  const pay = () => {
    if (!split || busy) return
    if (!emailOk) return setProblem('Check the email address, or leave it empty.')
    setBusy(true)
    setProblem('')
    try { localStorage.setItem(EMAIL_KEY, email.trim()) } catch { /* storage unavailable */ }
    startPayment(token, { memberId: member.id, round: due.round, amount: minor / 100, email: email.trim() || undefined })
      .catch((e: Error) => { setProblem(e.message); setBusy(false) })
    // On success the page goes to Paystack, so busy stays on.
  }

  if (!open) {
    const first = feesFor(due.minor, fees)
    return (
      <button
        onClick={() => { pick(due); setOpen(true) }}
        className="mt-4 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-(--t) text-[16px] font-semibold text-(--t-on) active:bg-(--t-deep)"
      >
        <Smartphone size={18} /> Pay {money(first.totalMinor)} online
      </button>
    )
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); pay() }} className="mt-5 space-y-5 rounded-[22px] bg-surface p-4">
      <p className="text-[15px] text-ink-soft">With mobile money or card, through Paystack. It's recorded straight away.</p>
      {rounds.length > 1 && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Round">
          {rounds.map((r) => (
            <button
              key={r.round} type="button" role="radio" aria-checked={r.round === due.round} onClick={() => pick(r)}
              className={`h-11 rounded-full px-4 text-[15px] font-semibold ${r.round === due.round ? 'bg-(--t) text-(--t-on)' : 'bg-page'}`}
            >
              Round {r.round + 1}
            </button>
          ))}
        </div>
      )}
      <label className="block">
        <span className="mb-2 block text-[15px] font-semibold">Contribution ({currencySymbol(currency)})</span>
        <input
          className={`${inputClass} tnum !bg-page`} inputMode="decimal"
          value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^\d.]/g, '')); setProblem('') }}
        />
        <span className="mt-1 block text-[14px] text-ink-soft">
          {minor > due.minor
            ? `That's more than the ${money(due.minor)} owed for round ${due.round + 1}.`
            : `${money(due.minor)} owed for round ${due.round + 1}. You can pay part of it.`}
        </span>
      </label>
      <label className="block">
        <span className="mb-2 block text-[15px] font-semibold">Email for your receipt</span>
        <input
          className={`${inputClass} !bg-page`} type="email" inputMode="email" autoComplete="email" maxLength={120}
          placeholder="Optional" value={email} onChange={(e) => setEmail(e.target.value)}
        />
        {!emailOk && <span className="mt-1 block text-[14px] font-semibold text-late">Check the address, or leave it empty.</span>}
      </label>

      {split && (
        <div className="tnum text-[15px]">
          <div className="flex justify-between"><span>Contribution</span><span>{money(split.amountMinor)}</span></div>
          <button type="button" onClick={() => setShowFees(!showFees)} aria-expanded={showFees} className="flex w-full justify-between text-ink-soft">
            <span className="underline underline-offset-4">Fees</span><span>{money(split.feeMinor)}</span>
          </button>
          {showFees && (
            <p className="mt-1 text-[14px] text-ink-soft">
              Paystack's charge and Circle's {fees.circlePercent}%. Your organizer gets the full contribution.{' '}
              <LegalLink page="payments">Payments and refunds</LegalLink>
            </p>
          )}
          <div className="mt-2 flex justify-between border-t-2 border-page pt-2 font-semibold"><span>You pay</span><span>{money(split.totalMinor)}</span></div>
        </div>
      )}

      <button
        type="submit" disabled={busy || !split || !emailOk}
        className="h-13 w-full rounded-full bg-(--t) text-[16px] font-semibold text-(--t-on) active:bg-(--t-deep) disabled:opacity-40"
      >
        {busy ? 'Opening Paystack…' : split ? `Pay ${money(split.totalMinor)}` : 'Pay'}
      </button>
      {problem && <p role="alert" className="text-[15px] font-semibold text-late">{problem}</p>}
      <p className="text-center text-[13px] text-ink-soft">
        Paid securely through Paystack. <LegalLink page="payments">Refunds</LegalLink> · <LegalLink page="terms">Terms</LegalLink> · <LegalLink page="privacy">Privacy</LegalLink>
      </p>
    </form>
  )
}
