import { useEffect, useState } from 'react'
import { LegalLink } from '../components/Legal'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { buyPro, getPrices, proTestMode, useProUntil, waitForPayment, type Plan, type Prices } from '../lib/pro'
import { supabase, useAccount } from '../lib/cloud'
import { useSmsAvailable } from '../lib/auto-sms'
import { formatMoney } from '../lib/rounds'
import { BRAND } from '../lib/theme'
import { success } from '../lib/device'
import { goBack } from '../lib/nav'
import { ManyCircles, PatternBand } from '../components/Art'
import { Button, IconButton } from '../components/ui'

const BENEFITS = [
  ['Unlimited circles', 'Free runs one circle at a time.'],
  ['Member statements', 'Send anyone their own record.'],
] as const
const SMS_BENEFIT = ['SMS reminders', 'Text anyone who owes in one tap, or let Circle do it for you.'] as const

export default function Paywall() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const proUntil = useProUntil()
  const account = useAccount()
  const smsAvailable = useSmsAvailable()
  const [plan, setPlan] = useState<Plan>('yearly')
  const [prices, setPrices] = useState<Prices | null | undefined>(undefined) // undefined = loading
  const [buying, setBuying] = useState(false)
  const [attempt, setAttempt] = useState(0) // goes up with "Check again"
  const [unsure, setUnsure] = useState(false) // no answer about the payment yet
  const [checking, setChecking] = useState(false) // waiting to hear about a payment, so don't offer to pay twice
  const [message, setMessage] = useState<string | null>(null)
  const fromNew = params.get('from') === 'new'
  const payment = params.get('payment') // set when coming back from Paystack

  useEffect(() => {
    getPrices().then(setPrices)
  }, [])

  // Back from Paystack: find out whether the payment went through.
  useEffect(() => {
    if (!payment || !supabase || !account) return
    let stopped = false
    setChecking(true)
    setUnsure(false)
    setMessage('Checking your payment…')
    waitForPayment(payment, () => stopped).then((result) => {
      if (stopped) return
      setChecking(false)
      setUnsure(result === 'waiting')
      if (result === 'paid') success()
      setMessage(
        result === 'paid' ? 'Payment received. Thank you!'
        : result === 'failed' ? "The payment didn't go through. You can try again."
        : "Paystack hasn't confirmed your payment yet. If you approved it, check again in a minute.",
      )
    })
    return () => { stopped = true }
  }, [payment, account, attempt])

  const buy = () => {
    if (supabase && !account) return navigate('/account?next=pro')
    setBuying(true)
    setMessage(null)
    buyPro(plan)
      .then(() => {
        if (!proTestMode) return // the browser is on its way to Paystack
        success()
        if (fromNew) navigate('/new', { replace: true })
        else goBack(navigate)
      })
      .catch((e: unknown) => {
        setMessage(e instanceof Error ? e.message : "Couldn't start Pro. Try again.")
        setBuying(false)
      })
  }

  // What to show where a price goes: the price, a loading dot, or a note when there isn't one.
  const priceLabel = (p: Plan) =>
    prices ? formatMoney(prices[p].amount, prices[p].currency) : prices === undefined ? '…' : proTestMode ? 'Test mode' : 'Unavailable'
  const yearlySaving = prices ? Math.round((1 - prices.yearly.amount / (prices.monthly.amount * 12)) * 100) : 0
  const until = proUntil && new Date(proUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div className="flex min-h-dvh flex-col">
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-6">
          <header className="flex h-12 items-center justify-end">
            <IconButton label="Close" onClick={() => goBack(navigate)} className="-mr-2"><X size={22} /></IconButton>
          </header>
          <ManyCircles className="mx-auto w-full max-w-[300px]" />
          <h1 className="mt-5 font-display text-[34px] font-bold leading-[1.05] tracking-tight">
            {fromNew ? 'Run more than one circle' : 'Circle Pro'}
          </h1>
          <p className="mt-2 text-[17px] opacity-85">For organizers with more than one group.</p>
        </div>
      </PatternBand>

      <div className="pb-safe flex flex-1 flex-col px-5 pt-10">
        <ul className="space-y-5">
          {[...BENEFITS, ...(smsAvailable ? [SMS_BENEFIT] : [])].map(([title, body]) => (
            <li key={title} className="flex gap-3">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-(--t) text-(--t-on)">
                <Check size={14} strokeWidth={3.5} />
              </span>
              <span>
                <span className="block text-[17px] font-semibold">{title}</span>
                <span className="block text-[15px] leading-snug text-ink-soft">{body}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-8">
          {until && (
            <p className="mb-6 rounded-2xl bg-(--t-soft) p-4 text-center text-[16px] font-semibold">You have Pro until {until}</p>
          )}
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Plan">
            {(['yearly', 'monthly'] as const).map((p) => (
              <button
                key={p} role="radio" aria-checked={plan === p} onClick={() => setPlan(p)}
                className={`relative rounded-2xl p-4 text-left transition ${plan === p ? 'bg-(--t-soft) ring-2 ring-(--t)' : 'bg-surface'}`}
              >
                {p === 'yearly' && yearlySaving >= 5 && (
                  <span className="absolute -top-2.5 right-3 rounded-full bg-(--t-accent) px-2 py-0.5 text-[12px] font-bold text-(--t-accent-on)">
                    Save {yearlySaving}%
                  </span>
                )}
                <span className="block text-[15px] text-ink-soft">{p === 'yearly' ? '1 year' : '1 month'}</span>
                <span className="tnum mt-1 block font-display text-[22px] font-bold">{priceLabel(p)}</span>
              </button>
            ))}
          </div>
          <Button className="mt-4 w-full" disabled={buying || checking || (!proTestMode && !prices)} onClick={buy}>
            {buying ? 'Opening Paystack…' : supabase && !account ? 'Sign in to get Pro' : until ? 'Add more time' : 'Get Pro'}
          </Button>
          <p className="mt-3 text-center text-[14px] text-ink-soft">
            Pay once with mobile money or card. It doesn't renew by itself. <LegalLink page="payments">Refunds</LegalLink>
          </p>
          {message && (
            <p role="status" className="mt-3 text-center text-[15px] font-semibold">{message}</p>
          )}
          {unsure && (
            <Button variant="secondary" className="mt-3 w-full" onClick={() => setAttempt((n) => n + 1)}>Check again</Button>
          )}
        </div>
      </div>
    </div>
  )
}
