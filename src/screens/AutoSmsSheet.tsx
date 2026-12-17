import { useEffect, useState } from 'react'
import { loadAutoSms, saveAutoSms, type AutoSms } from '../lib/auto-sms'
import { dueDate, formatDay, type Snapshot } from '../lib/circle'
import { smsNumber, smsText } from '../lib/sms'
import { Button, Field, Sheet, inputClass } from '../components/ui'

interface AutoSmsSheetProps { open: boolean; onClose: () => void; snapshot: Snapshot }

/** Turns automatic texts on or off for a circle, and shows what was sent. Needs Pro, so also a signed-in account. */
export function AutoSmsSheet({ open, onClose, snapshot }: AutoSmsSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} label="Automatic texts">
      {/* Mounted only while open, so it loads afresh each time. */}
      {open && <AutoSmsBody snapshot={snapshot} onDone={onClose} />}
    </Sheet>
  )
}

const STATUS = { sent: 'Sent', failed: 'Not delivered', sending: 'Not confirmed' } as const

function AutoSmsBody({ snapshot: s, onDone }: { snapshot: Snapshot; onDone: () => void }) {
  const c = s.circle
  const [state, setState] = useState<AutoSms | 'loading' | 'failed'>('loading')
  const [name, setName] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = () => {
    setState('loading')
    loadAutoSms(c.id)
      .then((loaded) => { setState(loaded); setName(loaded.organizerName) })
      .catch(() => setState('failed'))
  }
  useEffect(load, [c.id])

  const save = (on: boolean) => {
    if (typeof state === 'string') return
    setBusy(true)
    setMessage('')
    saveAutoSms(c.id, on, name)
      .then(() => setState({ ...state, on, organizerName: name.trim() }))
      .catch((e: Error) => setMessage(e.message))
      .finally(() => setBusy(false))
  }

  const example = s.members[0]
  const without = s.members.filter((m) => !smsNumber(m.phone, c.currency))
  const nameOf = (id: string) => s.everyone.find((m) => m.id === id)?.name ?? 'Someone'

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Automatic texts</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        Circle texts people who still owe: the day before collection, and once more if they're late. Texts go out in the morning, in English.
      </p>

      {state === 'loading' ? (
        <p className="mt-5 rounded-2xl bg-surface p-4 text-[15px] text-ink-soft">Loading…</p>
      ) : state === 'failed' ? (
        <>
          <p className="mt-5 rounded-2xl bg-late-soft p-4 text-[15px] font-medium text-late">Couldn't load this. Check your connection.</p>
          <Button variant="secondary" className="mt-4 w-full" onClick={load}>Try again</Button>
        </>
      ) : (
        <div className="mt-5 space-y-5">
          {state.on ? (
            <p className="rounded-2xl bg-(--t-soft) p-4 text-[16px] font-semibold">
              On, signed "{state.organizerName}"
            </p>
          ) : (
            <Field label="Your name in the texts" hint="So members know it's really from you.">
              <input className={inputClass} value={name} maxLength={18} onChange={(e) => setName(e.target.value)} placeholder="e.g. Maame Esi" autoComplete="name" />
            </Field>
          )}

          {example && (
            <div>
              <h3 className="text-[14px] font-semibold text-ink-soft">Example</h3>
              <p className="mt-2 rounded-2xl bg-surface p-4 text-[16px]">
                {smsText({ name: example.name, organizer: name, circle: c.name, currency: c.currency, amount: c.amount, due: dueDate(c, c.currentRound) })}
              </p>
            </div>
          )}

          {without.length > 0 && (
            <p className="text-[15px]">
              <span className="font-semibold">Won't get texts: </span>
              {without.map((m) => m.name).join(', ')}. Add a Ghana mobile number in Edit circle.
            </p>
          )}

          {state.recent.length > 0 && (
            <div>
              <h3 className="text-[14px] font-semibold text-ink-soft">Latest texts</h3>
              <ul className="mt-2 overflow-hidden rounded-2xl bg-surface">
                {state.recent.map((r) => (
                  <li key={r.id} className="flex justify-between gap-3 border-b-2 border-page px-4 py-3 text-[15px] last:border-0">
                    <span className="min-w-0 truncate font-medium">{nameOf(r.memberId)}</span>
                    <span className={`shrink-0 ${r.status === 'sent' ? 'text-ink-soft' : 'font-semibold text-late'}`}>
                      {STATUS[r.status]} · {formatDay(new Date(r.at))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="tnum text-[14px] text-ink-soft">{state.usedThisMonth} of {state.monthlyLimit} texts used this month, across all your circles.</p>

          {state.on ? (
            <Button variant="secondary" className="w-full" disabled={busy} onClick={() => save(false)}>Turn off</Button>
          ) : (
            <>
              <label className="flex items-start gap-3 text-[16px]">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-(--t)" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                Everyone in this circle has agreed to get texts about it.
              </label>
              <Button className="w-full" disabled={busy || !agreed || !name.trim()} onClick={() => save(true)}>Turn on</Button>
            </>
          )}
          {message && <p role="alert" className="text-[15px] font-semibold text-late">{message}</p>}
        </div>
      )}

      <div className="mt-2 pb-2">
        <Button variant="ghost" className="w-full" onClick={onDone}>Done</Button>
      </div>
    </>
  )
}
