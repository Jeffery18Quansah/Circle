import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BellRing } from 'lucide-react'
import { daysUntil, dueDate, relativeDue, reminderText, type Snapshot } from '../lib/circle'
import { getTheme, themeVars } from '../lib/theme'
import { useMemberLink, withMemberLink } from '../lib/share-links'
import { shareText, tap } from '../lib/device'
import { RemindSheet } from './RemindButton'

/** How many days before a collection Home starts asking the organizer to chase people. */
const SOON_DAYS = 2

/**
 * The organizer's reminder: circles collecting in the next two days (or already late) that still have people to pay.
 * A web app can't wake the phone by itself, so this greets them when they open Circle.
 */
export function ChaseList({ rows }: { rows: Snapshot[] }) {
  const [reminding, setReminding] = useState<string | null>(null) // the id of the circle being chased
  const chase = rows
    .filter((s) => s.circle.status === 'active' && s.unpaid.length > 0)
    .map((s) => ({ s, due: dueDate(s.circle, s.circle.currentRound) }))
    .filter(({ due }) => daysUntil(due) <= SOON_DAYS)
    .sort((a, b) => a.due.getTime() - b.due.getTime())
  if (!chase.length) return null

  return (
    <section aria-labelledby="chase" className="mb-8">
      <h2 id="chase" className="font-display text-[20px] font-semibold">To chase</h2>
      <ul className="mt-3 overflow-hidden rounded-[22px] bg-surface">
        {chase.map(({ s, due }) => {
          const n = s.unpaid.length
          const late = daysUntil(due) < 0
          return (
            <li
              key={s.circle.id} style={themeVars(getTheme(s.circle.color))}
              className="flex min-h-16 items-center gap-2 border-b-2 border-page py-2 pl-4 pr-3 last:border-0"
            >
              <Link to={`/c/${s.circle.id}`} className="min-w-0 flex-1">
                <span className="block text-[16px] font-medium">{n} {n === 1 ? "person hasn't" : "people haven't"} paid</span>
                <span className="block text-[14px] text-ink-soft">
                  {s.circle.name} · <span className={late ? 'font-semibold text-late' : ''}>{late ? relativeDue(due) : `due ${relativeDue(due)}`}</span>
                </span>
              </Link>
              <button
                onClick={() => { tap(); setReminding(s.circle.id) }}
                aria-label={`Remind ${s.circle.name}`}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-(--t) px-4 text-[15px] font-semibold text-(--t-on)"
              >
                <BellRing size={16} aria-hidden /> Remind
              </button>
              <ChaseSheet snapshot={s} open={reminding === s.circle.id} onClose={() => setReminding(null)} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ChaseSheet({ snapshot: s, open, onClose }: { snapshot: Snapshot; open: boolean; onClose: () => void }) {
  const memberLink = useMemberLink(s.circle.id)
  return (
    <RemindSheet
      target={open ? 'choose' : null} onClose={onClose} snapshot={s}
      onGroup={() => shareText(withMemberLink(reminderText(s), memberLink))}
    />
  )
}
