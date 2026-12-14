// The payout order as a list of turns, used by New circle and Edit circle.
// Most people hold one turn. Someone can hold a second slot, and two people can share one slot.
import { useState } from 'react'
import { Reorder, useDragControls } from 'motion/react'
import { Check, GripVertical, MoreHorizontal } from 'lucide-react'
import { uid } from '../lib/circle'
import { Button, Field, IconButton, Sheet, inputClass } from './ui'

export interface PersonDraft { id: string; name: string; phone: string }
export interface TurnDraft { key: string; holders: string[] } // person ids; one or two

/** One turn each, in list order. */
export const oneTurnEach = (people: PersonDraft[]): TurnDraft[] => people.map((p) => ({ key: uid(), holders: [p.id] }))

/** Keeps turns in step with the people list: drops people who were removed and gives new people a turn at the end. */
export function syncTurns(turns: TurnDraft[], people: PersonDraft[]): TurnDraft[] {
  const ids = new Set(people.map((p) => p.id))
  const kept = turns
    .map((t) => ({ ...t, holders: t.holders.filter((h) => ids.has(h)) }))
    .filter((t) => t.holders.length > 0)
  const placed = new Set(kept.flatMap((t) => t.holders))
  return [...kept, ...oneTurnEach(people.filter((p) => !placed.has(p.id)))]
}

/** What each person holds: the rounds (0-based) they collect in. */
export const turnsByPerson = (turns: TurnDraft[]) => {
  const map = new Map<string, number[]>()
  turns.forEach((t, i) => t.holders.forEach((h) => map.set(h, [...(map.get(h) ?? []), i])))
  return map
}

interface Props {
  people: PersonDraft[]
  turns: TurnDraft[]
  onTurnsChange: (turns: TurnDraft[]) => void
  dateFor: (round: number) => string
  locked?: number                                   // the first turns are already paid out and can't change
  onPersonChange?: (id: string, patch: Partial<PersonDraft>) => void // edit name and phone (Edit circle)
  onRemovePerson?: (id: string) => void
  maxTurns: number
}

export function TurnList({ people, turns, onTurnsChange, dateFor, locked = 0, onPersonChange, onRemovePerson, maxTurns }: Props) {
  const [menuFor, setMenuFor] = useState<string | null>(null) // a turn key
  const byId = new Map(people.map((p) => [p.id, p]))
  const counts = turnsByPerson(turns)
  const fixed = turns.slice(0, locked)
  const open = turns.slice(locked)

  const nameOf = (t: TurnDraft) => t.holders.map((h) => byId.get(h)?.name ?? '').join(' & ')
  const caption = (t: TurnDraft, i: number) => {
    const extra = t.holders.length > 1 ? 'Shared slot, half each'
      : (counts.get(t.holders[0])?.length ?? 0) > 1 ? `One of ${counts.get(t.holders[0])?.length} slots` : ''
    return [i < locked ? 'Collected' : `Collects ${dateFor(i)}`, extra].filter(Boolean).join(' · ')
  }

  return (
    <>
      {fixed.length > 0 && (
        <ul className="mb-2 space-y-2">
          {fixed.map((t, i) => (
            <li key={t.key} className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface pl-4 pr-1">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-(--t) text-(--t-on)" title={`Collected in round ${i + 1}`}>
                <Check size={15} strokeWidth={3} />
              </span>
              <TurnText name={nameOf(t)} caption={caption(t, i)} />
              {onPersonChange && (
                <IconButton label={`Options for ${nameOf(t)}`} onClick={() => setMenuFor(t.key)}>
                  <MoreHorizontal size={20} className="text-ink-faint" />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}

      <Reorder.Group axis="y" values={open} onReorder={(next) => onTurnsChange([...fixed, ...next])} className="space-y-2">
        {open.map((t, j) => (
          <TurnItem key={t.key} turn={t} number={locked + j + 1} name={nameOf(t)} caption={caption(t, locked + j)} onMenu={() => setMenuFor(t.key)} />
        ))}
      </Reorder.Group>

      <TurnMenu
        turnKey={menuFor}
        onClose={() => setMenuFor(null)}
        people={people}
        turns={turns}
        locked={locked}
        maxTurns={maxTurns}
        onTurnsChange={onTurnsChange}
        onPersonChange={onPersonChange}
        onRemovePerson={onRemovePerson}
      />
    </>
  )
}

function TurnText({ name, caption }: { name: string; caption: string }) {
  return (
    <div className="min-w-0 flex-1 py-2">
      <div className="truncate text-[16px] font-semibold">{name}</div>
      <div className="truncate text-[13px] text-ink-soft">{caption}</div>
    </div>
  )
}

interface TurnItemProps { turn: TurnDraft; number: number; name: string; caption: string; onMenu: () => void }

function TurnItem({ turn, number, name, caption, onMenu }: TurnItemProps) {
  const controls = useDragControls()
  return (
    <Reorder.Item
      value={turn}
      dragListener={false}
      dragControls={controls}
      className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface pl-4 pr-1"
      whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px -12px rgba(27,21,48,.35)' }}
    >
      <span className="tnum grid size-8 shrink-0 place-items-center rounded-full bg-page text-[14px] font-bold text-ink-soft">{number}</span>
      <TurnText name={name} caption={caption} />
      <IconButton label={`Options for ${name}`} onClick={onMenu}>
        <MoreHorizontal size={20} className="text-ink-faint" />
      </IconButton>
      <button
        type="button"
        aria-label={`Drag ${name}`}
        onPointerDown={(e) => controls.start(e)}
        className="grid size-11 touch-none place-items-center text-ink-faint"
      >
        <GripVertical size={20} />
      </button>
    </Reorder.Item>
  )
}

// ---------- the options for one turn ----------

interface TurnMenuProps extends Omit<Props, 'dateFor'> { turnKey: string | null; onClose: () => void }

function TurnMenu({ turnKey, onClose, ...rest }: TurnMenuProps) {
  const turn = rest.turns.find((t) => t.key === turnKey)
  return (
    <Sheet open={turn !== undefined} onClose={onClose} label="Slot options">
      {turn && <TurnMenuBody key={turn.key} turn={turn} onDone={onClose} {...rest} />}
    </Sheet>
  )
}

function TurnMenuBody({
  turn, onDone, people, turns, locked = 0, maxTurns, onTurnsChange, onPersonChange, onRemovePerson,
}: Omit<TurnMenuProps, 'turnKey' | 'onClose'> & { turn: TurnDraft; onDone: () => void }) {
  const [picking, setPicking] = useState(false)
  const byId = new Map(people.map((p) => [p.id, p]))
  const counts = turnsByPerson(turns)
  const index = turns.findIndex((t) => t.key === turn.key)
  const isLocked = index < locked
  const solo = turn.holders.length === 1 ? turn.holders[0] : null
  const soloName = solo ? byId.get(solo)?.name ?? '' : ''
  const soloTurns = solo ? counts.get(solo)?.length ?? 0 : 0
  const full = turns.length >= maxTurns

  const change = (next: TurnDraft[]) => { onTurnsChange(next); onDone() }

  // People who can share this slot: on their own in a single slot that hasn't been paid out.
  const partners = people.filter((p) => {
    if (p.id === solo) return false
    const mine = counts.get(p.id) ?? []
    if (mine.length !== 1 || mine[0] < locked) return false
    return turns[mine[0]].holders.length === 1
  })

  if (picking && solo) {
    return (
      <>
        <h2 className="font-display text-[24px] font-bold">Share with…</h2>
        <p className="mt-1 text-[15px] text-ink-soft">They each pay half and get half the pot. Their own slot goes.</p>
        <ul className="mt-4 overflow-hidden rounded-[22px] bg-surface">
          {partners.map((p) => (
            <li key={p.id} className="border-b-2 border-page last:border-0">
              <button
                className="flex min-h-14 w-full items-center px-4 text-left text-[16px] font-medium active:bg-line"
                onClick={() => change(
                  turns
                    .filter((t) => !(t.holders.length === 1 && t.holders[0] === p.id))
                    .map((t) => (t.key === turn.key ? { ...t, holders: [solo, p.id] } : t)),
                )}
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
        {partners.length === 0 && <p className="mt-4 text-[15px] text-ink-soft">Nobody else is free to share. Add them first.</p>}
        <div className="mt-4 pb-2"><Button variant="ghost" className="w-full" onClick={() => setPicking(false)}>Back</Button></div>
      </>
    )
  }

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">{turn.holders.map((h) => byId.get(h)?.name).join(' & ')}</h2>
      <p className="mt-1 text-[15px] text-ink-soft">Slot {index + 1}{isLocked ? ' · already paid out' : ''}</p>

      {onPersonChange && (
        <div className="mt-5 space-y-4">
          {turn.holders.map((h) => {
            const p = byId.get(h)
            if (!p) return null
            return (
              <div key={h} className="space-y-2">
                <Field label={turn.holders.length > 1 ? `Name (${p.name || 'person'})` : 'Name'}>
                  <input className={inputClass} value={p.name} onChange={(e) => onPersonChange(h, { name: e.target.value })} />
                </Field>
                <input
                  className={inputClass} value={p.phone} onChange={(e) => onPersonChange(h, { phone: e.target.value })}
                  type="tel" inputMode="tel" autoComplete="off" placeholder="Phone, for WhatsApp (optional)" aria-label={`Phone for ${p.name}`}
                />
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-6 flex flex-col gap-2 pb-2">
        {!isLocked && solo && soloTurns === 1 && (
          <>
            <Button variant="secondary" disabled={full} onClick={() => change([...turns, { key: uid(), holders: [solo] }])}>
              Give {soloName.split(/\s+/)[0]} a second slot
            </Button>
            <Button variant="secondary" onClick={() => setPicking(true)}>Share this slot with someone</Button>
          </>
        )}
        {!isLocked && solo && soloTurns > 1 && (
          <Button variant="secondary" onClick={() => change(turns.filter((t) => t.key !== turn.key))}>Remove this second slot</Button>
        )}
        {!isLocked && turn.holders.length > 1 && (
          <Button variant="secondary" disabled={full} onClick={() => change([
            ...turns.map((t) => (t.key === turn.key ? { ...t, holders: [turn.holders[0]] } : t)),
            { key: uid(), holders: [turn.holders[1]] },
          ])}>
            Stop sharing (each gets their own slot)
          </Button>
        )}
        {!isLocked && onRemovePerson && turn.holders.map((h) => (counts.get(h) ?? []).every((r) => r >= locked) && (
          <Button key={h} variant="ghost" className="!text-late" onClick={() => { onRemovePerson(h); onDone() }}>
            Remove {byId.get(h)?.name}
          </Button>
        ))}
        <Button variant="ghost" onClick={onDone}>Done</Button>
      </div>
    </>
  )
}
