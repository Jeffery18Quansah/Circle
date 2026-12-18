import { useEffect, useRef } from 'react'
import type { Member } from '../lib/db'
import { dueDate, firstName, formatDay, formatMoney, isCurrentMember } from '../lib/rounds'
import { buildLedger, round2, shareCaption } from '../lib/ledger'
import type { SharedCircle } from './shared-circle'
import { ReportForm } from './ReportForm'
import { PayForm } from './PayForm'

interface MemberRecordProps { data: SharedCircle; member: Member; token: string; onReported: () => void; onClose: () => void }

/** One person's record, as a panel over the member page: paid, owed, and when they collect. */
export function MemberRecord({ data, member, token, onReported, onClose }: MemberRecordProps) {
  // hooks
  const done = useRef<HTMLButtonElement>(null)

  // variables
  const { circle } = data
  const money = (x: number) => formatMoney(x, circle.currency)
  const ledger = buildLedger(circle, data.members, data.payments)
  const mine = data.payments.filter((p) => p.memberId === member.id)
  const paidTotal = round2(mine.reduce((sum, p) => sum + ledger.due(member, p.round).paid, 0))
  const owing = ledger.owed.filter((o) => o.member.id === member.id)
  const owingTotal = round2(owing.reduce((sum, o) => sum + o.balance, 0))
  const now = ledger.thisRound.find((d) => d.member.id === member.id)
  const myTurns = ledger.turns.filter((t) => t.holders.some((h) => h.id === member.id))
  const unpaid = [...owing, ...(now && now.balance > 0 ? [now] : [])]
  const reported = new Set(data.reports.filter((r) => r.memberId === member.id).map((r) => r.round))
  const caption = shareCaption(member, ledger.turns, firstName)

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
        {caption && <p className="text-[15px] text-ink-soft">{caption}</p>}

        <dl className="mt-4 overflow-hidden rounded-[22px] bg-surface">
          <Line label="Paid" value={money(paidTotal)} />
          {owing.length > 0 && (
            <Line label="Still owed" value={`${money(owingTotal)} (${owing.map((o) => `round ${o.round + 1}`).join(', ')})`} warn />
          )}
          {now && now.balance > 0 && (
            <Line
              label="Due now"
              value={`${money(now.balance)}${now.paid > 0 ? ` left of ${money(now.due)}` : ''} by ${formatDay(dueDate(circle, circle.currentRound))}`}
            />
          )}
          {myTurns.map((t) => {
            const payout = data.payouts.find((p) => p.round === t.round)
            return payout ? (
              <Line key={t.round} label="Collected" value={`${money(round2(payout.amount / t.holders.length))} in round ${t.round + 1}`} />
            ) : (
              <Line key={t.round} label="Collects" value={`${formatDay(dueDate(circle, t.round))} (round ${t.round + 1})`} />
            )
          })}
        </dl>

        {unpaid.length > 0 && data.collect && (
          <PayForm data={data} member={member} fees={data.collect} token={token} />
        )}
        {unpaid.length > 0 && (
          <ReportForm
            dues={unpaid} reported={reported} currency={circle.currency} token={token} onReported={onReported}
            secondary={Boolean(data.collect)}
          />
        )}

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
