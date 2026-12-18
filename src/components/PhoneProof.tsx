import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { checkPhoneCode, sendPhoneCode, showPhone } from '../lib/online'
import { success, warn } from '../lib/device'
import { Button, Field, inputClass } from './ui'

interface PhoneProofProps {
  /** Called with the proved number, as digits with the country code (233…). */
  onProved: (phone: string) => void
  initial?: string
  label?: string
  onLight?: boolean // the form sits on the page colour, not on a card
}

/** Proves a phone number is yours: we text it a 6-digit code, you type it back. */
export function PhoneProof({ onProved, initial = '', label = 'Your phone number', onLight = false }: PhoneProofProps) {
  const [phone, setPhone] = useState(initial)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = `${inputClass} ${onLight ? '' : '!bg-page'}`

  const send = () => {
    setBusy(true)
    setError(null)
    sendPhoneCode(phone)
      .then((to) => { setSentTo(to); setCode('') })
      .catch((e: Error) => { warn(); setError(e.message) })
      .finally(() => setBusy(false))
  }

  const check = () => {
    if (!sentTo) return
    setBusy(true)
    setError(null)
    checkPhoneCode(sentTo, code)
      .then((proved) => { success(); onProved(proved) })
      .catch((e: Error) => { warn(); setError(e.message) })
      .finally(() => setBusy(false))
  }

  return (
    <div>
      {!sentTo ? (
        <form onSubmit={(e) => { e.preventDefault(); if (phone.replace(/\D/g, '').length >= 9) send() }}>
          <Field label={label} hint="We text it a code to check it's yours.">
            <input
              className={`${input} tnum`} type="tel" inputMode="tel" autoComplete="tel"
              value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="024 123 4567"
            />
          </Field>
          <Button type="submit" className="mt-4 w-full" disabled={busy || phone.replace(/\D/g, '').length < 9}>
            <MessageSquare size={18} /> {busy ? 'Sending…' : 'Text me a code'}
          </Button>
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) check() }}>
          <Field label="Code" hint={`Texted to ${showPhone(sentTo)}. It can take a minute.`}>
            <input
              className={`${input} tnum font-display !text-[22px] font-semibold tracking-[0.3em]`}
              inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6}
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456"
            />
          </Field>
          <Button type="submit" className="mt-4 w-full" disabled={busy || code.length !== 6}>Confirm number</Button>
          <div className="mt-2 flex gap-2">
            <Button type="button" variant="ghost" className="flex-1" disabled={busy} onClick={send}>Send again</Button>
            <Button type="button" variant="ghost" className="flex-1" onClick={() => { setSentTo(null); setError(null) }}>
              Change number
            </Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-3 rounded-2xl bg-late-soft p-4 text-[15px] font-medium text-late">{error}</p>}
    </div>
  )
}
