import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { getPrices, restorePro, startPro, storeAvailable, usePro, type Plan, type Prices } from '../lib/pro'
import { BRAND } from '../lib/theme'
import { rescheduleAllReminders, success } from '../lib/native'
import { goBack } from '../lib/nav'
import { ManyCircles, PatternBand } from '../components/Art'
import { Button, IconButton } from '../components/ui'

const BENEFITS = [
  ['Unlimited circles', 'Free runs one circle at a time.'],
  ['Collection reminders', 'A nudge the day before each payout.'],
  ['Member statements', 'Send anyone their own record.'],
] as const

export default function Paywall() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const pro = usePro()
  const [plan, setPlan] = useState<Plan>('yearly')
  const [prices, setPrices] = useState<Prices | null | undefined>(undefined) // undefined = loading
  const [buying, setBuying] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const fromNew = params.get('from') === 'new'

  useEffect(() => {
    getPrices().then(setPrices)
  }, [])

  const restore = () => {
    setMessage(null)
    restorePro()
      .then((found) => setMessage(found ? 'Pro restored.' : 'No purchase found.'))
      .catch(() => setMessage("Couldn't check purchases. Try again."))
  }

  const buy = () => {
    setBuying(true)
    setMessage(null)
    startPro(plan)
      .then(async (result) => {
        if (result === 'cancelled') return
        await rescheduleAllReminders() // reminders are a Pro feature, so set them up for running circles now
        success()
        if (fromNew) navigate('/new', { replace: true })
        else goBack(navigate)
      })
      .catch((e: unknown) => setMessage(e instanceof Error ? e.message : "Couldn't start Pro. Try again."))
      .finally(() => setBuying(false))
  }

  // What to show where a price goes: the store price, a loading dot, or a note when there's no store.
  const priceLabel = (p: Plan) =>
    prices ? prices[p] : prices === undefined ? '…' : storeAvailable ? 'Unavailable' : 'Test mode'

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
          {BENEFITS.map(([title, body]) => (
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
          {pro ? (
            <p className="rounded-2xl bg-(--t-soft) p-4 text-center text-[16px] font-semibold">You have Pro. Thank you!</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Plan">
                {(['yearly', 'monthly'] as const).map((p) => (
                  <button
                    key={p} role="radio" aria-checked={plan === p} onClick={() => setPlan(p)}
                    className={`relative rounded-2xl p-4 text-left transition ${plan === p ? 'bg-(--t-soft) ring-2 ring-(--t)' : 'bg-surface'}`}
                  >
                    {p === 'yearly' && prices && prices.yearlySaving >= 5 && (
                      <span className="absolute -top-2.5 right-3 rounded-full bg-(--t-accent) px-2 py-0.5 text-[12px] font-bold text-(--t-accent-on)">
                        Save {prices.yearlySaving}%
                      </span>
                    )}
                    <span className="block text-[15px] text-ink-soft">{p === 'yearly' ? 'Yearly' : 'Monthly'}</span>
                    <span className="tnum mt-1 block font-display text-[22px] font-bold">{priceLabel(p)}</span>
                  </button>
                ))}
              </div>
              <Button className="mt-4 w-full" disabled={buying || (storeAvailable && !prices)} onClick={buy}>
                {buying ? 'Opening store…' : 'Start Pro'}
              </Button>
              <button className="mt-2 h-11 w-full text-[15px] font-medium text-ink-soft" onClick={restore}>
                Restore purchase
              </button>
              {message && (
                <p role="status" className="text-center text-[15px] font-medium text-ink-soft">{message}</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
