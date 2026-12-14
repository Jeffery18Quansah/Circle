import { useEffect, useRef } from 'react'
import type { Member } from '../lib/db'
import { dueDate, formatDay, formatMoney, isCurrentMember, owedFromEarlierRounds } from '../lib/rounds'
import type { SharedCircle } from './shared-circle'

interface MemberRecordProps { data: SharedCircle; member: Member; onClose: () => void }

/** One person's record, as a panel over the member page: paid, owed, and when they collect. */
export function MemberRecord({ data, member, onClose }: MemberRecordProps) {
  // hooks
  const done = useRef<HTMLButtonElement>(null)

  // variables
  const { circle } = data
  const mine = data.payments.filter((p) => p.memberId === member.id)
  const paidTotal = mine.reduce((sum, p) => sum + (p.amount ?? circle.amount), 0)
  const owing = owedFromEarlierRounds(circle, data.members, data.payments).filter((o) => o.member.id === member.id)
  const dueNow =
    circle.status === 'active' &&
    isCurrentMember(member) &&
    !mine.some((p) => p.round === circle.currentRound)
  const payout = data.payouts.find((p) => p.memberId === member.id)

  // effect
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    done.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      opener?.focus({ preventScroll: true })
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={member.name}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden />
      <div className="pb-safe relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-page px-6 pt-6 text-ink">
        <h2 className="font-display text-[24px] font-bold">{member.name}</h2>
        {!isCurrentMember(member) && <p className="text-[15px] text-ink-soft">Left the circle</p>}

        <dl className="mt-4 overflow-hidden rounded-[22px] bg-surface">
          <Line label="Paid" value={`${formatMoney(paidTotal, circle.currency)} over ${mine.length} ${mine.length === 1 ? 'round' : 'rounds'}`} />
          {owing.length > 0 && (
            <Line
              label="Still owed"
              value={`${formatMoney(owing.length * circle.amount, circle.currency)} (${owing.map((o) => `round ${o.round + 1}`).join(', ')})`}
              warn
            />
          )}
          {dueNow && (
            <Line label="Due now" value={`${formatMoney(circle.amount, circle.currency)} by ${formatDay(dueDate(circle, circle.currentRound))}`} />
          )}
          {payout ? (
            <Line label="Collected" value={`${formatMoney(payout.amount, circle.currency)} in round ${payout.round + 1}`} />
          ) : isCurrentMember(member) ? (
            <Line label="Collects" value={`${formatDay(dueDate(circle, member.position))} (round ${member.position + 1})`} />
          ) : null}
        </dl>

        <button
          ref={done}
          onClick={onClose}
          className="mb-2 mt-5 h-13 w-full rounded-full text-[16px] font-semibold text-ink-soft active:bg-surface"
        >
          Done
        </button>
      </div>
    </div>
  )
}

interface LineProps { label: string; value: string; warn?: boolean }

function Line({ label, value, warn = false }: LineProps) {
  return (
    <div className="border-b-2 border-page px-4 py-3 last:border-0">
      <dt className="text-[13px] text-ink-soft">{label}</dt>
      <dd className={`tnum text-[16px] font-medium ${warn ? 'text-late' : ''}`}>{value}</dd>
    </div>
  )
}
