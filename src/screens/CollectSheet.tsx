import { useEffect, useState } from 'react'
import { LegalLink } from '../components/Legal'
import { Building2, Check, Smartphone } from 'lucide-react'
import {
  confirmPayoutAccount, isCollecting, listPayoutBanks, loadPayoutAccount, provedPhones, savePayoutAccount, setCollecting,
  showPhone, type PayoutAccount, type PayoutBank,
} from '../lib/online'
import { COLLECT_CURRENCY, DEFAULT_FEES, feesFor } from '../lib/collect'
import { formatMoney } from '../lib/rounds'
import { success, tap, warn } from '../lib/device'
import { PhoneProof } from '../components/PhoneProof'
import { Button, Field, Sheet, inputClass } from '../components/ui'

interface CollectSheetProps {
  open: boolean
  onClose: () => void
  circleId: string
  circleName: string
  currency: string
  amount: number
  signedIn: boolean
  onSignIn: () => void
}

/** Lets members pay this circle online through Paystack, to the organizer's own MoMo wallet or bank account. */
export function CollectSheet({ open, onClose, ...rest }: CollectSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} label="Payments online">
      {open && <CollectBody {...rest} onDone={onClose} />}
    </Sheet>
  )
}

type Load = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; account: PayoutAccount | null; on: boolean }

function CollectBody({
  circleId, circleName, currency, amount, signedIn, onSignIn, onDone,
}: Omit<CollectSheetProps, 'open' | 'onClose'> & { onDone: () => void }) {
  const [state, setState] = useState<Load>({ status: 'loading' })
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = () => {
    setState({ status: 'loading' })
    Promise.all([loadPayoutAccount(), isCollecting(circleId)])
      .then(([account, on]) => setState({ status: 'ready', account, on }))
      .catch(() => setState({ status: 'failed' }))
  }
  useEffect(() => { if (signedIn) load() }, [])

  const toggle = (on: boolean) => {
    setBusy(true)
    setMessage('')
    setCollecting(circleId, on)
      .then(() => { tap(); setState((s) => (s.status === 'ready' ? { ...s, on } : s)) })
      .catch((e: Error) => { warn(); setMessage(e.message) })
      .finally(() => setBusy(false))
  }

  const example = feesFor(Math.round(amount * 100), DEFAULT_FEES)
  const money = (minor: number) => formatMoney(minor / 100, COLLECT_CURRENCY)

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Payments online</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        Members pay from their member link with mobile money or card. It's recorded for you straight away, and the money
        goes to your own account, usually the next working day. Circle never holds it.
      </p>

      <div className="mt-5 space-y-4" aria-live="polite">
        {currency !== COLLECT_CURRENCY ? (
          <p className="rounded-2xl bg-surface p-4 text-[15px]">For now this works for circles in Ghana cedis (GH₵) only.</p>
        ) : !signedIn ? (
          <>
            <p className="rounded-2xl bg-surface p-4 text-[15px]">Sign in first, so members can reach the circle online.</p>
            <Button className="w-full" onClick={onSignIn}>Sign in</Button>
          </>
        ) : state.status === 'loading' ? (
          <p className="rounded-2xl bg-surface p-4 text-[15px] text-ink-soft">Checking…</p>
        ) : state.status === 'failed' ? (
          <>
            <p className="rounded-2xl bg-late-soft p-4 text-[15px] font-medium text-late">Couldn't check. Check your connection.</p>
            <Button variant="secondary" className="w-full" onClick={load}>Try again</Button>
          </>
        ) : !state.account?.confirmed || changing ? (
          <AccountForm
            onDone={() => {
              setChanging(false)
              // A new account starts collecting in this circle; that's why they set it up from here.
              setCollecting(circleId, true).catch(() => { /* they can switch it on below */ }).finally(load)
            }}
            onCancel={state.account?.confirmed ? () => setChanging(false) : undefined}
          />
        ) : (
          <>
            <div className="rounded-2xl bg-surface p-4">
              <span className="block text-[13px] text-ink-soft">Paid to</span>
              <span className="block text-[17px] font-semibold">{state.account.accountName}</span>
              <span className="tnum block text-[14px] text-ink-soft">{state.account.bankName} ••{state.account.last4}</span>
              <Button variant="ghost" className="!-ml-3 !h-10 !px-3 !text-[15px]" onClick={() => setChanging(true)}>Change account</Button>
            </div>

            <button
              role="switch" aria-checked={state.on} disabled={busy} onClick={() => toggle(!state.on)}
              className="flex w-full items-center gap-4 rounded-2xl bg-surface p-4 text-left active:bg-line disabled:opacity-60"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-medium">Members of {circleName} can pay online</span>
                <span className="block text-[14px] text-ink-soft">{state.on ? 'A Pay button shows on their member link' : 'Off: they pay you directly, as before'}</span>
              </span>
              <span className={`relative h-8 w-13 shrink-0 rounded-full transition ${state.on ? 'bg-(--t)' : 'bg-line'}`} aria-hidden>
                <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${state.on ? 'left-6' : 'left-1'}`} />
              </span>
            </button>
          </>
        )}

        {currency === COLLECT_CURRENCY && (
          <p className="text-[14px] leading-relaxed text-ink-soft">
            You get the full contribution. Members pay a small fee on top for Paystack and Circle: a {money(example.amountMinor)} contribution
            costs them {money(example.totalMinor)}. Paying you directly and tapping “I've paid” still works too.{' '}
            <LegalLink page="payments">How payments work</LegalLink>
          </p>
        )}
        {message && <p role="alert" className="text-[15px] font-semibold text-late">{message}</p>}
      </div>

      <Button variant="ghost" className="mb-2 mt-5 w-full" onClick={onDone}>Done</Button>
    </>
  )
}

type Step =
  | { step: 'form' }
  | { step: 'confirm'; accountName: string; named: boolean; bankName: string; last4: string }

/** Choose MoMo or bank, save it with Paystack, then confirm the name it found is yours. */
function AccountForm({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [kind, setKind] = useState<'momo' | 'bank'>('momo')
  const [banks, setBanks] = useState<PayoutBank[] | null>(null)
  const [phones, setPhones] = useState<string[] | null>(null)
  const [bankCode, setBankCode] = useState('')
  const [number, setNumber] = useState('')
  const [proving, setProving] = useState(false)
  const [step, setStep] = useState<Step>({ step: 'form' })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    listPayoutBanks().then(setBanks).catch((e: Error) => setMessage(e.message))
    provedPhones().then((p) => { setPhones(p); if (p[0]) setNumber(p[0]) }).catch(() => setPhones([]))
  }, [])

  const choices = (banks ?? []).filter((b) => b.kind === kind)
  const ready = bankCode && (kind === 'momo' ? Boolean(number) : /^\d{6,20}$/.test(number.replace(/\s/g, '')))

  const switchKind = (k: 'momo' | 'bank') => {
    setKind(k)
    setBankCode('')
    setNumber(k === 'momo' ? phones?.[0] ?? '' : '')
    setMessage('')
  }

  const save = () => {
    setBusy(true)
    setMessage('')
    savePayoutAccount(kind, bankCode, number)
      .then((r) => setStep({ step: 'confirm', ...r }))
      .catch((e: Error) => { warn(); setMessage(e.message) })
      .finally(() => setBusy(false))
  }

  const confirm = () => {
    setBusy(true)
    setMessage('')
    confirmPayoutAccount()
      .then(() => { success(); onDone() })
      .catch((e: Error) => { warn(); setMessage(e.message) })
      .finally(() => setBusy(false))
  }

  if (step.step === 'confirm') {
    return (
      <div className="rounded-2xl bg-surface p-4">
        <p className="text-[16px]">Payments will go to</p>
        <p className="mt-1 font-display text-[22px] font-bold">{step.accountName}</p>
        <p className="tnum text-[14px] text-ink-soft">{step.bankName} ••{step.last4}</p>
        {!step.named && <p className="mt-2 text-[15px] text-ink-soft">Paystack doesn't show the name on this wallet. It's a number you confirmed with a code.</p>}
        <p className="mt-3 text-[16px] font-medium">{step.named ? 'Is that you?' : 'Is that the right wallet?'}</p>
        <div className="mt-3 flex flex-col gap-2">
          <Button disabled={busy} onClick={confirm}><Check size={18} /> {step.named ? "Yes, that's me" : "Yes, that's right"}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setStep({ step: 'form' })}>No, fix the number</Button>
        </div>
        {message && <p role="alert" className="mt-3 text-[15px] font-semibold text-late">{message}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Where payments go">
        {([['momo', 'Mobile money', Smartphone], ['bank', 'Bank account', Building2]] as const).map(([k, label, Icon]) => (
          <button
            key={k} role="radio" aria-checked={kind === k} onClick={() => switchKind(k)}
            className={`flex h-13 items-center justify-center gap-2 rounded-full text-[15px] font-semibold ${kind === k ? 'bg-(--t) text-(--t-on)' : 'bg-surface text-ink'}`}
          >
            <Icon size={18} /> {label}
          </button>
        ))}
      </div>

      {kind === 'momo' && phones !== null && (phones.length === 0 || proving) ? (
        <div className="rounded-2xl bg-surface p-4">
          <PhoneProof
            label="Your mobile money number"
            onProved={(p) => { setPhones((list) => [...new Set([...(list ?? []), p])]); setNumber(p); setProving(false) }}
          />
          {proving && <Button variant="ghost" className="mt-2 w-full" onClick={() => setProving(false)}>Cancel</Button>}
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) save() }}>
          <Field label={kind === 'momo' ? 'Network' : 'Bank'}>
            <select className={inputClass} value={bankCode} onChange={(e) => setBankCode(e.target.value)} disabled={!banks}>
              <option value="">{banks ? 'Choose…' : 'Loading…'}</option>
              {choices.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
            </select>
          </Field>
          {kind === 'momo' ? (
            <Field label="Mobile money number" hint="Only numbers you've confirmed with a texted code, so money can't go to a mistyped number.">
              <select className={`${inputClass} tnum`} value={number} onChange={(e) => {
                if (e.target.value === '+') setProving(true)
                else setNumber(e.target.value)
              }}>
                {(phones ?? []).map((p) => <option key={p} value={p}>{showPhone(p)}</option>)}
                <option value="+">Add another number…</option>
              </select>
            </Field>
          ) : (
            <Field label="Account number">
              <input
                className={`${inputClass} tnum`} inputMode="numeric" value={number}
                onChange={(e) => setNumber(e.target.value.replace(/[^\d\s]/g, ''))} placeholder="Account number"
              />
            </Field>
          )}
          <Button type="submit" className="w-full" disabled={busy || !ready}>{busy ? 'Checking with Paystack…' : 'Continue'}</Button>
          {onCancel && <Button type="button" variant="ghost" className="w-full" onClick={onCancel}>Cancel</Button>}
        </form>
      )}
      {message && <p role="alert" className="text-[15px] font-semibold text-late">{message}</p>}
    </div>
  )
}
