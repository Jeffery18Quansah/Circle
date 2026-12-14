import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Shuffle, UserPlus, X } from 'lucide-react'
import {
  CURRENCIES, FREQUENCY_LABEL, FREQUENCY_UNIT, MAX_MEMBERS, addPeriods, createCircle, currencySymbol,
  formatDay, formatMoney, toISODay, uid,
} from '../lib/circle'
import type { FeeType, Frequency } from '../lib/db'
import { db } from '../lib/db'
import { THEMES, getTheme, themeVars } from '../lib/theme'
import { scheduleRoundReminder, success, tap } from '../lib/native'
import { FREE_CIRCLE_LIMIT, countsTowardLimit, usePro } from '../lib/pro'
import { goBack } from '../lib/nav'
import { BeadPath, Calabash, PatternBand, Trio } from '../components/Art'
import { ThemePicker } from '../components/ThemePicker'
import { FeeField, feeToSave } from '../components/FeeField'
import { TurnList, syncTurns, turnsByPerson, type PersonDraft, type TurnDraft } from '../components/TurnList'
import { Button, Field, IconButton, inputClass } from '../components/ui'

const STEPS = ['The basics', 'Who is in', 'Payout order'] as const

export default function NewCircle() {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('GHS')
  const [frequency, setFrequency] = useState<Frequency>('weekly')
  const [startDate, setStartDate] = useState(() => toISODay(addPeriods(toISODay(new Date()), 'weekly', 1)))
  const [themeKey, setThemeKey] = useState(THEMES[0].key)
  const [members, setMembers] = useState<PersonDraft[]>([])
  const [turns, setTurns] = useState<TurnDraft[]>([]) // the payout order, built from the members on step 3
  const [feeType, setFeeType] = useState<FeeType | ''>('')
  const [feeValue, setFeeValue] = useState('')
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const pro = usePro()
  const theme = getTheme(themeKey)

  // Home already checks the free limit; this also covers opening this screen directly.
  useEffect(() => {
    if (pro) return
    db.circles.filter(countsTowardLimit).count().then((used) => {
      if (used >= FREE_CIRCLE_LIMIT) navigate('/pro?from=new', { replace: true })
    })
  }, [pro, navigate])

  const amt = Number(amount)
  const feeOk = !feeType || (Number(feeValue) > 0 && (feeType === 'fixed' || Number(feeValue) < 100))
  const basicsOk = name.trim().length > 0 && amt > 0 && !!startDate && feeOk
  const membersOk = members.length >= 2

  const full = Math.max(members.length, turns.length) >= MAX_MEMBERS

  const addMember = () => {
    const n = newName.trim()
    if (!n || full) return
    setMembers((m) => [...m, { id: uid(), name: n, phone: newPhone.trim() }])
    setNewName('')
    setNewPhone('')
    tap()
    nameInput.current?.focus()
  }

  const shuffle = () => {
    const a = [...turns]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]]
    }
    setTurns(a)
    tap()
  }

  const create = async () => {
    setSaving(true)
    const held = turnsByPerson(turns)
    const id = await createCircle({
      name, amount: amt, currency, frequency, startDate, color: themeKey, ...feeToSave(feeType, feeValue),
      members: members.filter((m) => held.has(m.id)).map((m) => ({ name: m.name, phone: m.phone, turns: held.get(m.id) })),
    })
    const c = await db.circles.get(id)
    const first = turns[0]?.holders.map((h) => members.find((m) => m.id === h)?.name.split(/\s+/)[0]).join(' & ')
    if (c && first) await scheduleRoundReminder(c, 0, turns.length, first)
    success()
    navigate(`/c/${id}`, { replace: true })
  }

  const back = () => (step === 0 ? goBack(navigate) : setStep(step - 1))
  const slots = step === 2 ? turns.length : members.length
  const pot = amt * slots
  const endDate = slots ? addPeriods(startDate, frequency, slots - 1) : null

  return (
    <div className="flex min-h-dvh flex-col" style={themeVars(theme)}>
      <PatternBand theme={theme}>
        <div className="pt-safe px-5 pb-6">
          <header className="flex h-12 items-center gap-2">
            <IconButton label="Back" onClick={back} className="-ml-2"><ArrowLeft size={22} /></IconButton>
            <div className="flex flex-1 gap-1.5" aria-label={`Step ${step + 1} of 3`}>
              {STEPS.map((_, i) => (
                <span key={i} className={`h-1.5 flex-1 rounded-full bg-current transition-opacity ${i <= step ? 'opacity-100' : 'opacity-25'}`} />
              ))}
            </div>
            <span className="tnum w-11 text-right text-[14px] font-semibold opacity-75">{step + 1}/3</span>
          </header>
          <div className="mt-4 flex items-end justify-between gap-3">
            <h1 className="pb-2 font-display text-[32px] font-bold leading-[1.05] tracking-tight">{STEPS[step]}</h1>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.2 }}
                className="w-[118px] shrink-0"
              >
                {step === 0 && <Calabash size={104} className="ml-auto" />}
                {step === 1 && <Trio className="w-full" />}
                {step === 2 && <BeadPath theme={theme} className="w-full" />}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </PatternBand>

      <div className="flex-1 space-y-7 px-5 pb-36 pt-10">
        {step === 0 && (
          <>
            <Field label="Circle name">
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Makola traders susu" autoFocus />
            </Field>

            <Field label="Each person pays">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-display text-[20px] font-semibold text-ink-soft">
                    {currencySymbol(currency)}
                  </span>
                  <input
                    className={`${inputClass} tnum font-display !text-[22px] font-semibold`}
                    style={{ paddingLeft: `${currencySymbol(currency).length * 13 + 22}px` }}
                    inputMode="decimal" value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
                    placeholder="200"
                  />
                </div>
                <select
                  aria-label="Currency"
                  className={`${inputClass} !w-28 appearance-none text-center font-semibold`}
                  value={currency} onChange={(e) => setCurrency(e.target.value)}
                >
                  {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
              </div>
            </Field>

            <fieldset>
              <legend className="mb-2 text-[15px] font-semibold">How often</legend>
              <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface p-1">
                {(Object.keys(FREQUENCY_LABEL) as Frequency[]).map((f) => (
                  <button
                    key={f} type="button" onClick={() => setFrequency(f)} aria-pressed={frequency === f}
                    className={`h-11 rounded-xl text-[15px] font-semibold transition ${frequency === f ? 'bg-(--t) text-(--t-on)' : 'text-ink-soft'}`}
                  >
                    {FREQUENCY_LABEL[f]}
                  </button>
                ))}
              </div>
            </fieldset>

            <Field label="First collection" hint="The first person collects on this day.">
              <input type="date" className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>

            <FeeField
              feeType={feeType} feeValue={feeValue} currency={currency}
              onChange={(t, v) => { setFeeType(t); setFeeValue(v) }}
            />
            <ThemePicker value={themeKey} onChange={setThemeKey} />
          </>
        )}

        {step === 1 && (
          <>
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); addMember() }}>
              <input
                ref={nameInput} className={inputClass} value={newName} onChange={(e) => setNewName(e.target.value)}
                placeholder="Member name" autoFocus enterKeyHint="done" aria-label="Member name"
              />
              <div className="flex gap-2">
                <input
                  className={inputClass} value={newPhone} onChange={(e) => setNewPhone(e.target.value)}
                  type="tel" inputMode="tel" autoComplete="off" enterKeyHint="done"
                  placeholder="Phone, for WhatsApp (optional)" aria-label="Phone number, optional"
                />
                <Button type="submit" className="!px-4" aria-label="Add member" disabled={!newName.trim() || full}>
                  <UserPlus size={20} />
                </Button>
              </div>
            </form>
            <p className={`-mt-4 text-[14px] ${full ? 'font-semibold text-ink' : 'text-ink-soft'}`}>
              {full ? `Up to ${MAX_MEMBERS} members` : 'Include yourself if you pay in.'}
            </p>

            {members.length > 0 && (
              <ul className="overflow-hidden rounded-[20px] bg-surface">
                {members.map((m, i) => (
                  <li key={m.id} className="flex h-14 items-center gap-3 border-b border-page pl-4 pr-1 last:border-0">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-(--t-soft) font-display text-[13px] font-bold text-ink">
                      {m.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px]">{m.name}</span>
                      {m.phone && <span className="tnum block truncate text-[13px] text-ink-faint">{m.phone}</span>}
                    </span>
                    <IconButton label={`Remove ${m.name}`} onClick={() => setMembers(members.filter((_, j) => j !== i))}>
                      <X size={18} className="text-ink-faint" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            {members.length > 0 && amt > 0 && (
              <p className="text-[15px] text-ink-soft">
                {members.length} {members.length === 1 ? 'person' : 'people'} · pot{' '}
                <span className="tnum font-semibold text-ink">{formatMoney(pot, currency)}</span>
              </p>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <div className="flex items-center justify-between gap-4">
              <p className="text-[15px] leading-snug text-ink-soft">Drag to reorder, or draw at random. Tap ⋯ for two slots or a shared slot.</p>
              <Button variant="secondary" onClick={shuffle} className="!h-11 shrink-0 !px-4 text-[15px]">
                <Shuffle size={17} /> Draw
              </Button>
            </div>

            <TurnList
              people={members}
              turns={turns}
              onTurnsChange={setTurns}
              dateFor={(i) => formatDay(addPeriods(startDate, frequency, i))}
              onRemovePerson={(personId) => {
                const rest = members.filter((m) => m.id !== personId)
                setMembers(rest)
                setTurns((list) => syncTurns(list, rest))
              }}
              maxTurns={MAX_MEMBERS}
            />

            {endDate && (
              <dl className="grid grid-cols-3 gap-2 rounded-[20px] bg-(--t-soft) p-4 text-ink">
                <Stat label={`Each ${FREQUENCY_UNIT[frequency]}`} value={formatMoney(amt, currency)} />
                <Stat label="Pot" value={formatMoney(pot, currency)} />
                <Stat label="Ends" value={formatDay(endDate)} />
              </dl>
            )}
          </>
        )}
      </div>

      <div className="pb-safe fixed inset-x-0 bottom-0 mx-auto max-w-md bg-gradient-to-t from-page via-page to-page/0 px-5 pt-6">
        {step < 2 ? (
          <Button className="w-full" disabled={step === 0 ? !basicsOk : !membersOk} onClick={() => { if (step === 1) setTurns((list) => syncTurns(list, members)); setStep(step + 1) }}>
            {step === 1 && !membersOk ? 'Add at least 2 members' : 'Continue'}
          </Button>
        ) : (
          <Button className="w-full" disabled={saving} onClick={create}>Create circle</Button>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-ink-soft">{label}</dt>
      <dd className="tnum truncate font-display text-[17px] font-semibold">{value}</dd>
    </div>
  )
}
