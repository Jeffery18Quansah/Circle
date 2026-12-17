import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { BellRing, Check, ChevronRight, Coins } from 'lucide-react'
import {
  daysUntil, dueDate, firstName, formatMoney, getPayment, loadAllSnapshots, markNotPaid, paymentId, relativeDue, reminderText, restorePayment,
  round2, splitOwed, togglePayment, type Due, type Snapshot,
} from '../lib/circle'
import { BRAND, getTheme, themeVars } from '../lib/theme'
import { useAccount } from '../lib/cloud'
import { missingLinkNote, useMemberLink, withMemberLink } from '../lib/share-links'
import { shareText, tap } from '../lib/device'
import { Calabash, PatternBand } from '../components/Art'
import { RemindButton, RemindSheet } from '../components/RemindButton'
import { SwipeHint, SwipeRow, useSwipeHint } from '../components/SwipeRow'
import { MarkPaidButton, PageTitle, Toast, useToast } from '../components/ui'
import { PaymentSheet, ProofSheet, UnmarkSheet, hasProof, type PaymentTarget } from './CircleSheets'

/** Everyone still owing, across all circles, soonest collection first. */
export default function Unpaid() {
  const toast = useToast()
  const swipeHint = useSwipeHint()
  const groups = useLiveQuery(async () => {
    const all = await loadAllSnapshots()
    return all
      .filter((s) => s.unpaid.length + s.owed.length > 0)
      .sort((a, b) => dueDate(a.circle, a.circle.currentRound).getTime() - dueDate(b.circle, b.circle.currentRound).getTime())
  })

  if (!groups) return null
  const count = groups.reduce((n, s) => n + s.unpaid.length + s.owed.length, 0)

  return (
    <div className="pb-tabbar min-h-dvh">
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-8">
          <div className="h-12" />
          <PageTitle
            title="Unpaid"
            subtitle={count ? `${count} ${count === 1 ? 'payment' : 'payments'} in ${groups.length} ${groups.length === 1 ? 'circle' : 'circles'}` : 'Everyone is paid up'}
          />
        </div>
      </PatternBand>

      {count === 0 ? (
        <div className="px-5 pt-14 text-center">
          <Calabash size={96} className="mx-auto" />
          <p className="mt-4 font-display text-[22px] font-semibold">Nothing to chase</p>
          <p className="mt-1 text-[15px] text-ink-soft">New unpaid contributions show up here.</p>
        </div>
      ) : (
        <div className="space-y-6 px-5 pt-8">
          <SwipeHint what="a name" className="!-mb-2" />
          {groups.map((s, i) => (
            <CircleGroup
              key={s.circle.id}
              snapshot={s}
              peek={swipeHint && i === 0}
              onSaved={(text) => toast.show(text)}
              onPaid={async (d) => {
                tap()
                const before = await getPayment(s.circle, d.round, d.member)
                await togglePayment(s.circle, d.round, d.member)
                toast.show(`${firstName(d.member.name)} marked paid`, () => restorePayment(s.circle, d.round, d.member, before))
              }}
            />
          ))}
        </div>
      )}

      <Toast {...toast.props} offset={64} />
    </div>
  )
}

interface CircleGroupProps { snapshot: Snapshot; peek: boolean; onSaved: (message: string) => void; onPaid: (d: Due) => void }

function CircleGroup({ snapshot: s, peek, onSaved, onPaid }: CircleGroupProps) {
  const c = s.circle
  const account = useAccount()
  const memberLink = useMemberLink(c.id)
  const shareToGroup = () => {
    shareText(withMemberLink(reminderText(s), memberLink))
    const note = missingLinkNote(memberLink, account !== null)
    if (note) onSaved(note)
  }
  const [remindFor, setRemindFor] = useState<Due['member'] | 'choose' | null>(null)
  const [paymentFor, setPaymentFor] = useState<PaymentTarget | null>(null)
  const [proofFor, setProofFor] = useState<PaymentTarget | null>(null)
  const [unmarkFor, setUnmarkFor] = useState<PaymentTarget | null>(null)
  // People who have already collected come first: they're the ones most worth chasing.
  const { collected, waiting } = splitOwed(s.ledger, c.currentRound)
  const dues: Due[] = [...collected, ...waiting, ...s.ledger.thisRound.filter((d) => d.balance > 0)]
  const total = formatMoney(round2(dues.reduce((sum, d) => sum + d.balance, 0)), c.currency)

  return (
    <section style={themeVars(getTheme(c.color))} aria-label={c.name}>
      <div className="flex items-center gap-3">
        <Link to={`/c/${c.id}`} className="flex min-w-0 flex-1 items-center gap-2.5 py-1">
          <span className="size-3.5 shrink-0 rounded-full bg-(--t)" aria-hidden />
          <span className="truncate font-display text-[19px] font-semibold">{c.name}</span>
          <ChevronRight size={18} className="shrink-0 text-ink-faint" aria-hidden />
        </Link>
        <span className="tnum shrink-0 text-[15px] font-semibold text-ink-soft">{total}</span>
      </div>

      <ul className="mt-2 overflow-hidden rounded-[22px] bg-surface">
        {dues.map((d, i) => {
          const due = dueDate(c, d.round)
          const late = daysUntil(due) < 0
          return (
            <li key={`${d.round}:${d.member.id}`} className="border-b-2 border-page last:border-0">
              <SwipeRow
                name={d.member.name} peek={peek && i === 0}
                className="flex min-h-15 items-center gap-2 bg-surface py-2 pl-4 pr-3"
                actions={[
                  { label: 'Remind', icon: BellRing, onClick: () => setRemindFor(d.member) },
                  { label: 'Part pay', icon: Coins, onClick: () => setPaymentFor({ round: d.round, member: d.member }) },
                  { label: 'Paid', icon: Check, onClick: () => onPaid(d), main: true },
                ]}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[16px] font-medium">{d.member.name}</span>
                    {collected.includes(d) && (
                      <span className="shrink-0 rounded-full bg-late px-2 py-0.5 text-[12px] font-bold text-white dark:text-page">Collected</span>
                    )}
                  </span>
                  <span className={`block text-[13px] ${late ? 'font-semibold text-late' : 'text-ink-soft'}`}>
                    Round {d.round + 1} · {formatMoney(d.balance, c.currency)}{d.paid > 0 && ' left'} · {relativeDue(due)}
                  </span>
                </span>
                <RemindButton snapshot={s} member={d.member} />
                <MarkPaidButton name={d.member.name} round={d.round} onClick={() => onPaid(d)} />
              </SwipeRow>
            </li>
          )
        })}
      </ul>

      <button
        onClick={() => setRemindFor('choose')}
        className="mt-2 flex h-11 items-center gap-2 rounded-full px-3 text-[15px] font-semibold text-ink active:bg-surface"
      >
        <BellRing size={17} className="text-(--t-text)" /> Remind {dues.length === 1 ? firstName(dues[0].member.name) : 'everyone'}
      </button>

      <RemindSheet target={remindFor} onClose={() => setRemindFor(null)} snapshot={s} onGroup={shareToGroup} />
      <PaymentSheet
        target={paymentFor}
        onClose={() => setPaymentFor(null)}
        snapshot={s}
        onProof={setProofFor}
        onNotPaid={(t) => {
          const row = s.payments.find((p) => p.id === paymentId(c.id, t.round, t.member.id))
          if (hasProof(row)) setUnmarkFor(t)
          else markNotPaid(c, t.round, t.member)
        }}
        onRemind={setRemindFor}
        onSaved={onSaved}
      />
      <ProofSheet target={proofFor} onClose={() => setProofFor(null)} snapshot={s} />
      <UnmarkSheet
        target={unmarkFor}
        onClose={() => setUnmarkFor(null)}
        onConfirm={() => {
          if (unmarkFor) markNotPaid(c, unmarkFor.round, unmarkFor.member)
          setUnmarkFor(null)
        }}
      />
    </section>
  )
}
