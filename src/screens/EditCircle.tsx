import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Reorder, useDragControls } from 'motion/react'
import { ArrowLeft, Check, GripVertical, UserPlus, X } from 'lucide-react'
import { db, type Circle } from '../lib/db'
import { MAX_MEMBERS, currencySymbol, dueDate, firstName, formatDay, loadSnapshot, updateCircle, uid } from '../lib/circle'
import { getTheme, themeVars } from '../lib/theme'
import { goBack } from '../lib/nav'
import { cancelRoundReminder, pushBackHandler, scheduleRoundReminder, success, tap } from '../lib/native'
import { PatternBand } from '../components/Art'
import { ThemePicker } from '../components/ThemePicker'
import { Button, Field, IconButton, Sheet, inputClass } from '../components/ui'

interface Draft { id: string; name: string; phone: string }

/** One string for the whole form, so "has anything changed?" is a simple comparison. */
const formKey = (name: string, amount: string, themeKey: string, collected: Draft[], waiting: Draft[]) =>
  JSON.stringify([name, amount, themeKey, collected, waiting])

export default function EditCircle() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [circle, setCircle] = useState<Circle | null | undefined>(undefined) // undefined = still loading
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [themeKey, setThemeKey] = useState('')
  const [collected, setCollected] = useState<Draft[]>([]) // already had their turn: fixed in place
  const [waiting, setWaiting] = useState<Draft[]>([])     // still to collect: can be reordered or removed
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [initial, setInitial] = useState('') // the form as loaded, to spot unsaved changes
  const [confirmLeave, setConfirmLeave] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const dirty = initial !== '' && formKey(name, amount, themeKey, collected, waiting) !== initial

  // Load once into a local draft; nothing is saved until "Save changes".
  useEffect(() => {
    db.circles.get(id)
      .then(async (c) => {
        if (!c) {
          setCircle(null)
          return
        }
        const drafts = (await loadSnapshot(c)).members.map((m) => ({ id: m.id, name: m.name, phone: m.phone ?? '' }))
        const done = drafts.slice(0, c.currentRound)
        const rest = drafts.slice(c.currentRound)
        setCircle(c)
        setName(c.name)
        setAmount(String(c.amount))
        setThemeKey(c.color)
        setCollected(done)
        setWaiting(rest)
        setInitial(formKey(c.name, String(c.amount), c.color, done, rest))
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
  const amt = Number(amount)
  const all = [...collected, ...waiting]
  const problem =
    !name.trim() ? 'Add a name'
    : !(amt > 0) ? 'Enter an amount'
    : all.some((m) => !m.name.trim()) ? 'Every member needs a name'
    : all.length < 2 ? 'Add at least 2 members'
    : !complete && waiting.length === 0 ? 'Keep someone still to collect'
    : null

  const leave = () => (dirty ? setConfirmLeave(true) : goBack(navigate, `/c/${id}`))

  const change = (memberId: string, patch: Partial<Draft>) => {
    setCollected((list) => list.map((m) => (m.id === memberId ? { ...m, ...patch } : m)))
    setWaiting((list) => list.map((m) => (m.id === memberId ? { ...m, ...patch } : m)))
  }

  const full = all.length >= MAX_MEMBERS

  const addMember = () => {
    const n = newName.trim()
    if (!n || full) return
    setWaiting((list) => [...list, { id: uid(), name: n, phone: newPhone.trim() }])
    setNewName('')
    setNewPhone('')
    tap()
    nameInput.current?.focus()
  }

  const save = () => {
    if (problem) return
    setSaving(true)
    setError(null)
    updateCircle(circle, { name, amount: amt, color: themeKey, members: all })
      .then(async () => {
        // The reminder text names the recipient and the pot, which may have changed.
        const recipient = waiting[0]
        if (!complete && recipient) {
          const updated = { ...circle, name, amount: amt }
          await cancelRoundReminder(circle.id, circle.currentRound)
          await scheduleRoundReminder(updated, circle.currentRound, all.length, firstName(recipient.name))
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
          label="Each person pays"
          hint={complete ? 'Used for the next cycle.' : 'Applies from this round on.'}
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

        <ThemePicker value={themeKey} onChange={setThemeKey} />

        <section aria-labelledby="members-title">
          <h2 id="members-title" className="text-[15px] font-semibold">Members</h2>
          <p className="mb-3 mt-1 text-[14px] text-ink-soft">
            {complete ? 'Everyone has collected. Only names can change.' : 'Drag to swap turns.'}
          </p>

          {collected.length > 0 && (
            <ul className="mb-2 space-y-2">
              {collected.map((m, i) => (
                <li key={m.id} className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface pl-4 pr-4">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-(--t) text-(--t-on)" title={`Collected in round ${i + 1}`}>
                    <Check size={15} strokeWidth={3} />
                  </span>
                  <MemberFields member={m} onChange={(patch) => change(m.id, patch)} caption="Collected" />
                </li>
              ))}
            </ul>
          )}

          <Reorder.Group axis="y" values={waiting} onReorder={setWaiting} className="space-y-2">
            {waiting.map((m, i) => (
              <WaitingItem
                key={m.id}
                item={m}
                position={collected.length + i}
                date={formatDay(dueDate(circle, collected.length + i))}
                onChange={(patch) => change(m.id, patch)}
                onRemove={() => setWaiting((list) => list.filter((x) => x.id !== m.id))}
              />
            ))}
          </Reorder.Group>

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
          {!complete && full && <p className="mt-2 text-[14px] font-semibold">Up to {MAX_MEMBERS} members</p>}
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

interface MemberFieldsProps { member: Draft; onChange: (patch: Partial<Draft>) => void; caption: string }

/** Borderless name and phone fields that sit inside a member row, with a small line underneath. */
function MemberFields({ member, onChange, caption }: MemberFieldsProps) {
  const field = "w-full rounded-md bg-transparent focus:outline-none focus:ring-2 focus:ring-(--t)"
  return (
    <div className="min-w-0 flex-1 py-2">
      <input
        className={`${field} text-[16px] font-semibold text-ink`}
        value={member.name} onChange={(e) => onChange({ name: e.target.value })} aria-label="Member name"
      />
      <input
        className={`${field} tnum text-[14px] text-ink placeholder:text-ink-faint`}
        value={member.phone} onChange={(e) => onChange({ phone: e.target.value })}
        type="tel" inputMode="tel" autoComplete="off" placeholder="Add phone" aria-label="Member phone"
      />
      <div className="text-[13px] text-ink-soft">{caption}</div>
    </div>
  )
}

interface WaitingItemProps {
  item: Draft
  position: number
  date: string
  onChange: (patch: Partial<Draft>) => void
  onRemove: () => void
}

function WaitingItem({ item, position, date, onChange, onRemove }: WaitingItemProps) {
  const controls = useDragControls()
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface pl-4 pr-1"
      whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px -12px rgba(27,21,48,.35)' }}
    >
      <span className="tnum grid size-8 shrink-0 place-items-center rounded-full bg-page text-[14px] font-bold text-ink-soft">
        {position + 1}
      </span>
      <MemberFields member={item} onChange={onChange} caption={`Collects ${date}`} />
      <IconButton label={`Remove ${item.name}`} onClick={onRemove}>
        <X size={18} className="text-ink-faint" />
      </IconButton>
      <button
        type="button"
        aria-label={`Drag ${item.name}`}
        onPointerDown={(e) => controls.start(e)}
        className="grid size-11 touch-none place-items-center text-ink-faint"
      >
        <GripVertical size={20} />
      </button>
    </Reorder.Item>
  )
}
