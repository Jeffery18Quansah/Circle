import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageSquareText } from 'lucide-react'
import { firstName, type Snapshot } from '../lib/circle'
import { useAccount } from '../lib/cloud'
import { usePro } from '../lib/pro'
import { NAME_MAX, saveMyName, useMyName } from '../lib/profile'
import { sendSmsReminders, type SmsOutcome } from '../lib/sms-remind'
import { success, warn } from '../lib/device'
import { Button, Field, inputClass } from './ui'

/** Finishes a sentence that starts with the person's name. */
const PROBLEM: Record<Exclude<SmsOutcome, 'sent'>, string> = {
  failed: "may not have got it. Check the number.",
  too_soon: 'was already texted in the last hour.',
  limit: "wasn't texted: you've used all your texts for this month.",
  not_owing: "doesn't owe anything, so no text was sent.",
  no_number: "doesn't have a Ghana mobile number.",
  need_pro: "wasn't texted: your Pro has ended.",
  off: "wasn't texted: SMS is switched off right now.",
  not_set_up: "wasn't texted: SMS isn't working right now. Try WhatsApp.",
}

interface SmsSendProps {
  snapshot: Snapshot
  memberIds: string[]
  label: string
  organizer: string // who signs the text; asked for here the first time
  onOrganizer: (name: string) => void
}

/** The button that texts people straight away, then what came of it. */
export function SmsSend({ snapshot: s, memberIds, label, organizer, onOrganizer }: SmsSendProps) {
  const navigate = useNavigate()
  const account = useAccount()
  const pro = usePro() && account !== null
  const savedName = useMyName()
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Record<string, SmsOutcome> | null>(null)
  const [error, setError] = useState('')

  if (!pro) {
    return (
      <Button className="w-full" onClick={() => navigate('/pro')}>
        <MessageSquareText size={18} /> {label}
        <span className="rounded-full bg-(--t-accent) px-2 py-0.5 text-[12px] font-bold text-(--t-accent-on)">Pro</span>
      </Button>
    )
  }

  if (results) {
    const nameOf = (id: string) => firstName(s.everyone.find((m) => m.id === id)?.name ?? 'Someone')
    const sent = memberIds.filter((id) => results[id] === 'sent')
    return (
      <div role="status" className="space-y-2 rounded-2xl bg-(--t-soft) p-4 text-[16px]">
        {sent.length > 0 && <p className="font-semibold">SMS sent to {sent.length > 3 ? `${sent.length} people` : sent.map(nameOf).join(', ')}.</p>}
        {memberIds.map((id) => {
          const result = results[id] as SmsOutcome | undefined
          if (result === 'sent') return null
          return <p key={id}>{nameOf(id)} {result ? PROBLEM[result] : "wasn't texted. Try again."}</p>
        })}
      </div>
    )
  }

  const send = async () => {
    setBusy(true)
    setError('')
    try {
      const outcome = await sendSmsReminders(s.circle.id, memberIds, organizer.trim())
      if (!savedName) saveMyName(organizer)
      if (Object.values(outcome).includes('sent')) success()
      else warn()
      setResults(outcome)
    } catch (e) {
      warn()
      setError(e instanceof Error ? e.message : "Couldn't send SMS. Try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send() }}>
      {!savedName && (
        <Field label="Your name" hint="So they know it's really from you.">
          <input className={inputClass} value={organizer} maxLength={NAME_MAX} autoComplete="name" onChange={(e) => onOrganizer(e.target.value)} />
        </Field>
      )}
      <Button type="submit" className="w-full" disabled={busy || !organizer.trim()}>
        <MessageSquareText size={18} /> {busy ? 'Sending…' : label}
      </Button>
      {error && <p role="alert" className="text-[15px] font-semibold text-late">{error}</p>}
    </form>
  )
}
