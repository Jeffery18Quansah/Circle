import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, UserPlus } from 'lucide-react'
import { db, type Circle, type FeeType } from '../lib/db'
import {
  MAX_MEMBERS, currencySymbol, dueDate, firstName, formatDay, loadSnapshot, updateCircle, uid,
} from '../lib/circle'
import { getTheme, themeVars } from '../lib/theme'
import { goBack } from '../lib/nav'
import { cancelRoundReminder, pushBackHandler, scheduleRoundReminder, success, tap } from '../lib/native'
import { PatternBand } from '../components/Art'
import { ThemePicker } from '../components/ThemePicker'
import { FeeField, feeToSave } from '../components/FeeField'
import { TurnList, type PersonDraft, type TurnDraft } from '../components/TurnList'
import { Button, Field, IconButton, Sheet, inputClass } from '../components/ui'

/** One string for the whole form, so "has anything changed?" is a simple comparison. */
const formKey = (...parts: unknown[]) => JSON.stringify(parts)

export default function EditCircle() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [circle, setCircle] = useState<Circle | null | undefined>(undefined) // undefined = still loading
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [themeKey, setThemeKey] = useState('')
  const [feeType, setFeeType] = useState<FeeType | ''>('')
  const [feeValue, setFeeValue] = useState('')
  const [people, setPeople] = useState<PersonDraft[]>([])
  const [turns, setTurns] = useState<TurnDraft[]>([]) // the payout order; the first currentRound are fixed
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [initial, setInitial] = useState('') // the form as loaded, to spot unsaved changes
  const [confirmLeave, setConfirmLeave] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const turnShape = turns.map((t) => t.holders)
  const dirty = initial !== '' && formKey(name, amount, themeKey, feeType, feeValue, people, turnShape) !== initial

  // Load once into a local draft; nothing is saved until "Save changes".
  useEffect(() => {
    db.circles.get(id)
      .then(async (c) => {
        if (!c) {
          setCircle(null)
          return
        }
        const s = await loadSnapshot(c)
        const drafts = s.members.map((m) => ({ id: m.id, name: m.name, phone: m.phone ?? '' }))
        const order = s.ledger.turns.map((t) => ({ key: uid(), holders: t.holders.map((h) => h.id) }))
        setCircle(c)
        setName(c.name)
        setAmount(String(c.amount))
        setThemeKey(c.color)
        setFeeType(c.feeType ?? '')
        setFeeValue(c.feeValue ? String(c.feeValue) : '')
        setPeople(drafts)
        setTurns(order)
        setInitial(formKey(c.name, String(c.amount), c.color, c.feeType ?? '', c.feeValue ? String(c.feeValue) : '', drafts, order.map((t) => t.holders)))
      })
      .catch(() => setCircle(null))
  }, [id])

  // With unsaved changes, Android's back button asks first instead of leaving.
  useEffect(() => {
    if (!dirty) return
    return pushBackHandler(() => setConfirmLeave(true))
  }, [dirty])

  if (circle === undefined) return null
  if (circle === null) {
    return (
      <div className="pt-safe px-5">
        <IconButton label="Back" onClick={() => navigate('/')} className="-ml-2"><ArrowLeft size={22} /></IconButton>
        <p className="mt-10 text-[17px] text-ink-soft">This circle couldn't be found.</p>
      </div>
    )
  }

  const theme = getTheme(themeKey)
  const complete = circle.status === 'complete'
  const locked = Math.min(circle.currentRound, turns.length)
  const amt = Number(amount)
  const problem =
    !name.trim() ? 'Add a name'
    : !(amt > 0) ? 'Enter an amount'
    : people.some((m) => !m.name.trim()) ? 'Every member needs a name'
    : turns.length < 2 ? 'Add at least 2 slots'
    : !complete && turns.length <= locked ? 'Keep someone still to collect'
    : feeType && !(Number(feeValue) > 0) ? "Enter the organizer's cut"
    : feeType === 'percent' && Number(feeValue) >= 100 ? 'The cut must be under 100%'
    : null

  const leave = () => (dirty ? setConfirmLeave(true) : goBack(navigate, `/c/${id}`))

  const changePerson = (personId: string, patch: Partial<PersonDraft>) =>
    setPeople((list) => list.map((m) => (m.id === personId ? { ...m, ...patch } : m)))

  const removePerson = (personId: string) => {
    setPeople((list) => list.filter((m) => m.id !== personId))
    setTurns((list) => list
      .map((t) => ({ ...t, holders: t.holders.filter((h) => h !== personId) }))
      .filter((t) => t.holders.length > 0))
  }

  const full = turns.length >= MAX_MEMBERS

  const addMember = () => {
    const n = newName.trim()
    if (!n || full) return
    const person = { id: uid(), name: n, phone: newPhone.trim() }
    setPeople((list) => [...list, person])
    setTurns((list) => [...list, { key: uid(), holders: [person.id] }])
    setNewName('')
    setNewPhone('')
    tap()
    nameInput.current?.focus()
  }

  const save = () => {
    if (problem) return
    setSaving(true)
    setError(null)
    const fee = feeToSave(feeType, feeValue)
    updateCircle(circle, { name, amount: amt, color: themeKey, ...fee, people, turns: turns.map((t) => t.holders) })
      .then(async () => {
        // The reminder text names the recipient and the pot, which may have changed.
        const next = turns[circle.currentRound]
        if (!complete && next) {
          const updated = { ...circle, name, amount: amt }
          const names = next.holders.map((h) => firstName(people.find((p) => p.id === h)?.name ?? '')).join(' & ')
          await cancelRoundReminder(circle.id, circle.currentRound)
          await scheduleRoundReminder(updated, circle.currentRound, turns.length, names)
        }
        success()
        goBack(navigate, `/c/${circle.id}`)
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't save. Try again."))
      .finally(() => setSaving(false))
  }

  return (
    <div className="flex min-h-dvh flex-col" style={themeVars(theme)}>
      <PatternBand theme={theme}>
        <div className="pt-safe px-5 pb-6">
          <header className="flex h-12 items-center">
            <IconButton label="Back" onClick={leave} className="-ml-2"><ArrowLeft size={22} /></IconButton>
          </header>
          <h1 className="mt-4 pb-2 font-display text-[32px] font-bold leading-[1.05] tracking-tight">Edit circle</h1>
        </div>
      </PatternBand>

      <div className="flex-1 space-y-7 px-5 pb-36 pt-10">
        <Field label="Circle name">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>

        <Field
          label="Each slot pays"
          hint={complete ? 'Used for the next cycle.' : 'Applies from this round on. Two slots pay double; a shared slot pays half each.'}
        >
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-display text-[20px] font-semibold text-ink-soft">
              {currencySymbol(circle.currency)}
            </span>
            <input
              className={`${inputClass} tnum font-display !text-[22px] font-semibold`}
              style={{ paddingLeft: `${currencySymbol(circle.currency).length * 13 + 22}px` }}
              inputMode="decimal" value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
            />
          </div>
        </Field>

        <FeeField
          feeType={feeType} feeValue={feeValue} currency={circle.currency}
          onChange={(t, v) => { setFeeType(t); setFeeValue(v) }}
        />

        <ThemePicker value={themeKey} onChange={setThemeKey} />

        <section aria-labelledby="members-title">
          <h2 id="members-title" className="text-[15px] font-semibold">Slots</h2>
          <p className="mb-3 mt-1 text-[14px] text-ink-soft">
            {complete
              ? 'Everyone has collected. Only names can change.'
              : 'Drag to swap turns. Tap ⋯ to edit a name, give someone a second slot, or share a slot.'}
          </p>

          <TurnList
            people={people}
            turns={turns}
            onTurnsChange={setTurns}
            dateFor={(i) => formatDay(dueDate(circle, i))}
            locked={complete ? turns.length : locked}
            onPersonChange={changePerson}
            onRemovePerson={removePerson}
            maxTurns={MAX_MEMBERS}
          />

          {!complete && (
            <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); addMember() }}>
              <input
                ref={nameInput} className={inputClass} value={newName} onChange={(e) => setNewName(e.target.value)}
                placeholder="Add a member" enterKeyHint="done" aria-label="New member name"
              />
              <div className="flex gap-2">
                <input
                  className={inputClass} value={newPhone} onChange={(e) => setNewPhone(e.target.value)}
                  type="tel" inputMode="tel" autoComplete="off" enterKeyHint="done"
                  placeholder="Phone, for WhatsApp (optional)" aria-label="New member phone number, optional"
                />
                <Button type="submit" className="!px-4" aria-label="Add member" disabled={!newName.trim() || full}>
                  <UserPlus size={20} />
                </Button>
              </div>
            </form>
          )}
          {!complete && full && <p className="mt-2 text-[14px] font-semibold">Up to {MAX_MEMBERS} slots</p>}
        </section>

        {error && (
          <p role="alert" className="rounded-2xl bg-late-soft p-4 text-[15px] font-medium text-late">{error}</p>
        )}
      </div>

      <div className="pb-safe fixed inset-x-0 bottom-0 mx-auto max-w-md bg-gradient-to-t from-page via-page to-page/0 px-5 pt-6">
        <Button className="w-full" disabled={saving || problem !== null} onClick={save}>
          {problem ?? 'Save changes'}
        </Button>
      </div>

      <Sheet open={confirmLeave} onClose={() => setConfirmLeave(false)} label="Discard changes">
        <h2 className="font-display text-[24px] font-bold">Discard changes?</h2>
        <p className="mt-1.5 text-[16px] text-ink-soft">Your edits won't be saved.</p>
        <div className="mt-6 flex flex-col gap-2 pb-2">
          <Button variant="danger" onClick={() => { setConfirmLeave(false); goBack(navigate, `/c/${id}`) }}>Discard</Button>
          <Button variant="ghost" onClick={() => setConfirmLeave(false)}>Keep editing</Button>
        </div>
      </Sheet>
    </div>
  )
}
