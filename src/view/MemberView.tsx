import { useEffect, useState } from 'react'
import type { Member } from '../lib/db'
import {
  FREQUENCY_LABEL, daysUntil, dueDate, firstName, formatDay, formatMoney, isCurrentMember, relativeDue,
} from '../lib/rounds'
import { buildLedger, ringBeads, round2, shareCaption, turnName } from '../lib/ledger'
import { BRAND, getTheme, themeVars } from '../lib/theme'
import { Ring } from '../components/Ring'
import { Calabash, PatternBand } from '../components/Art'
import {
  getSharedCircleService, paymentReturn, tokenFromAddress, waitForMemberPayment, type PayResult, type SharedCircle,
} from './shared-circle'
import { MemberRecord } from './MemberRecord'

type State =
  | { status: 'loading' }
  | { status: 'inactive' }   // wrong or turned-off link, or a deleted circle
  | { status: 'error' }
  | { status: 'ready'; data: SharedCircle }

/** The page a member sees when they open a circle's link: the circle as the organizer keeps it, and "I've paid". */
export default function MemberView() {
  // state
  const [token] = useState(tokenFromAddress)
  const [state, setState] = useState<State>(token ? { status: 'loading' } : { status: 'inactive' })
  const [attempt, setAttempt] = useState(0)
  // Coming back from Paystack's checkout with ?reference=pay-…
  const [returning] = useState(paymentReturn)
  const [payment, setPayment] = useState<PayResult | 'checking' | null>(returning ? 'checking' : null)

  // effect
  useEffect(() => {
    if (!token) return
    getSharedCircleService(token)
      .then((data) => setState(data ? { status: 'ready', data } : { status: 'inactive' }))
      .catch(() => setState({ status: 'error' }))
  }, [token, attempt])

  useEffect(() => {
    if (!token || !returning) return
    window.history.replaceState(null, '', window.location.pathname) // so a reload doesn't check again
    let stopped = false
    waitForMemberPayment(token, returning, () => stopped).then((result) => {
      if (stopped) return
      setPayment(result)
      if (result === 'paid') reload()
    })
    return () => { stopped = true }
  }, [])

  useEffect(() => {
    if (state.status === 'ready') document.title = `${state.data.circle.name} · Circle`
  }, [state])

  // functions
  const retry = () => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  /** Loads again without the loading screen, e.g. after reporting a payment. */
  const reload = () => {
    if (!token) return
    getSharedCircleService(token)
      .then((data) => setState(data ? { status: 'ready', data } : { status: 'inactive' }))
      .catch(() => { /* keep showing what we have */ })
  }

  if (state.status === 'ready' && token) {
    return <CirclePage data={state.data} token={token} onReported={reload} payment={payment} onPaymentSeen={() => setPayment(null)} />
  }

  return (
    <div className="min-h-dvh" style={themeVars(BRAND)}>
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-10">
          <p className="pt-6 text-[14px] font-semibold opacity-80">Circle</p>
          {state.status === 'loading' ? (
            <div className="mt-3 space-y-3" aria-hidden>
              <div className="h-9 w-2/3 animate-pulse rounded-xl bg-current/20" />
              <div className="h-5 w-1/3 animate-pulse rounded-lg bg-current/20" />
            </div>
          ) : (
            <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">
              {state.status === 'inactive' ? "This link isn't active" : "Couldn't load the circle"}
            </h1>
          )}
        </div>
      </PatternBand>

      <div className="px-5 pt-10 text-center" aria-live="polite">
        {state.status === 'loading' && (
          <>
            <div className="mx-auto size-56 animate-pulse rounded-full bg-surface" aria-hidden />
            <p className="sr-only">Loading…</p>
          </>
        )}
        {state.status === 'inactive' && (
          <>
            <Calabash size={88} className="mx-auto" />
            <p className="mt-4 text-[16px] text-ink-soft">Ask your organizer for a new link.</p>
          </>
        )}
        {state.status === 'error' && (
          <>
            <p className="text-[16px] text-ink-soft">Check your connection and try again.</p>
            <button
              onClick={retry}
              className="mt-5 h-12 rounded-full bg-(--t) px-6 text-[16px] font-semibold text-(--t-on) active:bg-(--t-deep)"
            >
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  )
}

interface CirclePageProps {
  data: SharedCircle
  token: string
  onReported: () => void
  payment: PayResult | 'checking' | null
  onPaymentSeen: () => void
}

const PAYMENT_NOTE: Record<PayResult | 'checking', string> = {
  checking: 'Checking your payment…',
  paid: 'Payment received. Your organizer has been told, and it shows below.',
  failed: "That payment didn't go through. Nothing was taken. You can try again.",
  waiting: "Your payment hasn't come through yet. If you approved it, it will show here soon.",
}

function CirclePage({ data, token, onReported, payment, onPaymentSeen }: CirclePageProps) {
  // state
  const [selected, setSelected] = useState<Member | null>(null)
  const [allHistory, setAllHistory] = useState(false)

  // variables
  const { circle, payments, payouts, events } = data
  const theme = getTheme(circle.color)
  const everyone = data.members
  const members = everyone.filter(isCurrentMember)
  const ledger = buildLedger(circle, everyone, payments)
  const n = ledger.rounds
  const complete = circle.status === 'complete'
  const round = Math.min(circle.currentRound, n - 1)
  const turn = ledger.turns[round]
  const due = dueDate(circle, round)
  const pot = ledger.pot
  const paidNow = new Map(payments.filter((p) => p.round === circle.currentRound).map((p) => [p.memberId, p]))
  const paidIds = new Set(ledger.thisRound.filter((d) => d.balance <= 0).map((d) => d.member.id))
  const owed = ledger.owed
  const ring = ringBeads(ledger.turns, paidIds)
  const money = (x: number) => formatMoney(x, circle.currency)
  const late = !complete && daysUntil(due) < 0
  const reported = new Set(data.reports.map((r) => `${r.round}:${r.memberId}`))
  const shownEvents = allHistory ? events : events.slice(0, 15)

  return (
    <div className="min-h-dvh pb-16" style={themeVars(theme)}>
      <PatternBand theme={theme}>
        <div className="pt-safe pb-8">
          <div className="px-5 pt-6">
            <p className="text-[14px] font-semibold opacity-80">Circle</p>
            <h1 className="mt-1 font-display text-[30px] font-bold leading-[1.08] tracking-tight">{circle.name}</h1>
            <p className="mt-1 text-[15px] font-medium opacity-80">
              {FREQUENCY_LABEL[circle.frequency]} · {formatMoney(circle.amount, circle.currency)} each
            </p>
          </div>

          {n > 0 && (
            <section className="mt-5" aria-label="This round">
              <Ring members={ring.beads} paidIds={ring.paid} recipientPosition={round} theme={theme} size={300} complete={complete}>
                <div className="max-w-[160px]">
                  {complete ? (
                    <>
                      <Calabash size={60} className="mx-auto" />
                      <div className="mt-2 font-display text-[24px] font-bold leading-tight">Complete</div>
                      <div className="mt-1 text-[14px] opacity-80">Everyone has collected</div>
                    </>
                  ) : (
                    <>
                      <Calabash size={44} className="mx-auto" />
                      <div className="tnum mt-1 text-[13px] font-semibold opacity-75">Round {round + 1} of {n}</div>
                      <div className="tnum font-display text-[32px] font-bold leading-none tracking-tight">{formatMoney(pot, circle.currency)}</div>
                      <div className="mt-1.5 text-[15px] font-bold">to {turnName(turn, firstName)}</div>
                      <div className="text-[13px] font-medium opacity-80">{formatDay(due)} · {relativeDue(due)}</div>
                    </>
                  )}
                </div>
              </Ring>
            </section>
          )}
        </div>
      </PatternBand>

      {payment && (
        <div
          role="status"
          className={`mx-5 mt-6 flex items-start gap-3 rounded-[22px] p-4 text-[15px] font-medium ${payment === 'failed' ? 'bg-late-soft text-late' : 'bg-(--t-soft)'}`}
        >
          <span className="flex-1">{PAYMENT_NOTE[payment]}</span>
          {payment !== 'checking' && (
            <button onClick={onPaymentSeen} className="-m-1 h-8 rounded-full px-2 text-[14px] font-semibold opacity-80">OK</button>
          )}
        </div>
      )}

      {!complete && (
        <Section title="This round" detail={`${paidIds.size} of ${members.length} paid`}>
          <ul className="overflow-hidden rounded-[22px] bg-surface">
            {members.map((m) => {
              const d = ledger.due(m, circle.currentRound)
              const paid = d.balance <= 0 ? paidNow.get(m.id) : undefined
              const part = !paid && d.paid > 0
              const caption = [
                turn?.holders.some((h) => h.id === m.id) && 'Collecting',
                shareCaption(m, ledger.turns, firstName),
                part && `${money(d.paid)} of ${money(d.due)} paid`,
                !paid && reported.has(`${circle.currentRound}:${m.id}`) && 'Reported, waiting for the organizer',
              ].filter(Boolean).join(' · ')
              return (
                <li key={m.id} className="border-b-2 border-page last:border-0">
                  <RowButton onClick={() => setSelected(m)} label={`${m.name}: see their record`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-medium">{m.name}</span>
                      {caption && <span className="tnum block text-[13px] font-semibold text-ink-soft">{caption}</span>}
                    </span>
                    <span
                      className={`inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[14px] font-semibold ${
                        paid ? 'bg-(--t) text-(--t-on)' : late ? 'bg-late-soft text-late' : 'bg-page text-ink-soft'
                      }`}
                    >
                      {paid ? `Paid ${formatDay(new Date(paid.paidAt))}` : late ? 'Late' : 'Not yet'}
                    </span>
                  </RowButton>
                </li>
              )
            })}
          </ul>
          {paidIds.size < members.length && (
            <p className="mt-3 text-[14px] text-ink-soft">
              {data.collect ? 'Tap your name to pay online, or to tell your organizer you’ve paid.' : 'Paid already? Tap your name to tell your organizer.'}
            </p>
          )}
        </Section>
      )}

      {owed.length > 0 && (
        <Section title="Still owed" detail={money(round2(owed.reduce((sum, o) => sum + o.balance, 0)))} warn>
          <ul className="overflow-hidden rounded-[22px] bg-late-soft">
            {owed.map((o) => (
              <li key={`${o.round}:${o.member.id}`} className="border-b-2 border-page last:border-0">
                <RowButton onClick={() => setSelected(o.member)} label={`${o.member.name}: see their record`}>
                  <span className="min-w-0 flex-1 truncate text-[17px] font-medium">{o.member.name}</span>
                  <span className="tnum shrink-0 text-[14px] font-semibold text-late">Round {o.round + 1} · {money(o.balance)}</span>
                </RowButton>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Schedule">
        <ol className="overflow-hidden rounded-[22px] bg-surface">
          {ledger.turns.map((t) => {
            const i = t.round
            const out = payouts.find((p) => p.round === i)
            const isNow = !complete && i === round
            const each = t.holders.length > 1 && out ? ` (${money(round2(out.amount / t.holders.length))} each)` : ''
            return (
              <li key={i} className="border-b-2 border-page last:border-0">
                <RowButton onClick={() => setSelected(t.holders[0])} label={`${turnName(t)}: see their record`}>
                  <span className="tnum w-6 shrink-0 text-[14px] font-bold text-ink-faint">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[16px] ${isNow ? 'font-semibold' : ''}`}>{turnName(t)}</span>
                    <span className="tnum block text-[14px] text-ink-faint">
                      {out ? `Collected ${money(out.amount)}${each}` : formatDay(dueDate(circle, i))}
                      {isNow && ' · now'}
                    </span>
                  </span>
                </RowButton>
              </li>
            )
          })}
        </ol>
      </Section>

      <Section title="History" detail="Every change, newest first">
        {events.length === 0 ? (
          <p className="rounded-[22px] bg-surface px-4 py-5 text-[15px] text-ink-soft">No changes recorded yet.</p>
        ) : (
          <>
            <ul className="overflow-hidden rounded-[22px] bg-surface">
              {shownEvents.map((e, i) => (
                <li key={`${e.at}:${i}`} className="border-b-2 border-page px-4 py-3 last:border-0">
                  <span className="tnum block text-[13px] text-ink-faint">{formatDay(new Date(e.at))}, {timeOf(e.at)}</span>
                  <span className="block text-[15px]">{e.text}</span>
                </li>
              ))}
            </ul>
            {!allHistory && events.length > shownEvents.length && (
              <button onClick={() => setAllHistory(true)} className="mt-2 h-11 rounded-full px-3 text-[15px] font-semibold active:bg-surface">
                Show all {events.length}
              </button>
            )}
          </>
        )}
      </Section>

      <details className="group mx-5 mt-10 overflow-hidden rounded-[22px] bg-surface">
        <summary className="flex min-h-14 cursor-pointer list-none items-center px-4 text-[16px] font-semibold active:bg-line [&::-webkit-details-marker]:hidden">
          <span className="flex-1">What is this?</span>
          <span aria-hidden className="text-ink-faint transition group-open:rotate-180">⌄</span>
        </summary>
        <div className="space-y-2 px-4 pb-4 text-[15px] leading-relaxed text-ink-soft">
          <p>This is your susu’s record, kept by your organizer with Circle. Each round everyone pays in, and one person collects the whole pot, in the order shown above.</p>
          <p>Here you can see who has paid this round, whose turn it is to collect, and every change your organizer makes. Only your organizer can change it.</p>
          {!complete && <p>Paid already? Tap your name and tell your organizer. They’ll confirm it, and it will show here.</p>}
        </div>
      </details>

      <p className="mt-6 px-5 text-center text-[14px] text-ink-soft">
        Kept by your organizer with Circle
        {data.updatedAt && <><br />Updated {ago(data.updatedAt)}</>}
      </p>
      <p className="mt-3 px-5 text-center text-[14px]">
        <a href="/#/groups" className="font-semibold text-(--t-text) underline underline-offset-4">In more than one circle? See them all in Circle</a>
      </p>

      {selected && (
        <MemberRecord data={data} member={selected} token={token} onReported={onReported} onClose={() => setSelected(null)} />
      )}
    </div>
  )
}

interface SectionProps { title: string; detail?: string; warn?: boolean; children: React.ReactNode }

function Section({ title, detail, warn = false, children }: SectionProps) {
  return (
    <section className="mt-10 px-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[21px] font-semibold">{title}</h2>
        {detail && <span className={`tnum text-[15px] ${warn ? 'font-semibold text-late' : 'text-ink-soft'}`}>{detail}</span>}
      </div>
      {children}
    </section>
  )
}

interface RowButtonProps { onClick: () => void; label: string; children: React.ReactNode }

function RowButton({ onClick, label, children }: RowButtonProps) {
  return (
    <button onClick={onClick} aria-label={label} className="flex min-h-15 w-full items-center gap-3 px-4 py-2.5 text-left transition active:bg-line">
      {children}
    </button>
  )
}

const timeOf = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

function ago(at: number) {
  const minutes = Math.round((Date.now() - at) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return formatDay(new Date(at))
}
