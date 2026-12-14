import { useEffect, useState } from 'react'
import type { Member } from '../lib/db'
import {
  FREQUENCY_LABEL, daysUntil, dueDate, firstName, formatDay, formatMoney, isCurrentMember, owedFromEarlierRounds,
  relativeDue,
} from '../lib/rounds'
import { BRAND, getTheme, themeVars } from '../lib/theme'
import { Ring } from '../components/Ring'
import { Calabash, PatternBand } from '../components/Art'
import { getSharedCircleService, tokenFromAddress, type SharedCircle } from './shared-circle'
import { MemberRecord } from './MemberRecord'

type State =
  | { status: 'loading' }
  | { status: 'inactive' }   // wrong or turned-off link, or a deleted circle
  | { status: 'error' }
  | { status: 'ready'; data: SharedCircle }

/** The read-only page a member sees when they open a circle's link. */
export default function MemberView() {
  // state
  const [token] = useState(tokenFromAddress)
  const [state, setState] = useState<State>(token ? { status: 'loading' } : { status: 'inactive' })
  const [attempt, setAttempt] = useState(0)

  // effect
  useEffect(() => {
    if (!token) return
    getSharedCircleService(token)
      .then((data) => setState(data ? { status: 'ready', data } : { status: 'inactive' }))
      .catch(() => setState({ status: 'error' }))
  }, [token, attempt])

  useEffect(() => {
    if (state.status === 'ready') document.title = `${state.data.circle.name} · Circle`
  }, [state])

  // functions
  const retry = () => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  if (state.status === 'ready') return <CirclePage data={state.data} />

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

interface CirclePageProps { data: SharedCircle }

function CirclePage({ data }: CirclePageProps) {
  // state
  const [selected, setSelected] = useState<Member | null>(null)
  const [allHistory, setAllHistory] = useState(false)

  // variables
  const { circle, payments, payouts, events } = data
  const theme = getTheme(circle.color)
  const everyone = data.members
  const members = everyone.filter(isCurrentMember)
  const n = members.length
  const complete = circle.status === 'complete'
  const round = Math.min(circle.currentRound, n - 1)
  const recipient = members[round]
  const due = dueDate(circle, round)
  const pot = circle.amount * n
  const paidNow = new Map(payments.filter((p) => p.round === circle.currentRound).map((p) => [p.memberId, p]))
  const paidIds = new Set(paidNow.keys())
  const owed = owedFromEarlierRounds(circle, everyone, payments)
  const late = !complete && daysUntil(due) < 0
  const shownEvents = allHistory ? events : events.slice(0, 15)

  return (
    <div className="min-h-dvh pb-16" style={themeVars(theme)}>
      <PatternBand theme={theme}>
        <div className="pt-safe pb-8">
          <div className="px-5 pt-6">
            <p className="text-[14px] font-semibold opacity-80">Circle · read-only</p>
            <h1 className="mt-1 font-display text-[30px] font-bold leading-[1.08] tracking-tight">{circle.name}</h1>
            <p className="mt-1 text-[15px] font-medium opacity-80">
              {FREQUENCY_LABEL[circle.frequency]} · {formatMoney(circle.amount, circle.currency)} each
            </p>
          </div>

          {n > 0 && (
            <section className="mt-5" aria-label="This round">
              <Ring members={members} paidIds={paidIds} recipientPosition={round} theme={theme} size={300} complete={complete}>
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
                      <div className="mt-1.5 text-[15px] font-bold">to {recipient ? firstName(recipient.name) : '-'}</div>
                      <div className="text-[13px] font-medium opacity-80">{formatDay(due)} · {relativeDue(due)}</div>
                    </>
                  )}
                </div>
              </Ring>
            </section>
          )}
        </div>
      </PatternBand>

      {!complete && (
        <Section title="This round" detail={`${paidIds.size} of ${n} paid`}>
          <ul className="overflow-hidden rounded-[22px] bg-surface">
            {members.map((m) => {
              const paid = paidNow.get(m.id)
              return (
                <li key={m.id} className="border-b-2 border-page last:border-0">
                  <RowButton onClick={() => setSelected(m)} label={`${m.name}: see their record`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-medium">{m.name}</span>
                      {m.position === round && <span className="block text-[13px] font-semibold text-ink-soft">Collecting</span>}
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
        </Section>
      )}

      {owed.length > 0 && (
        <Section title="Still owed" detail={formatMoney(owed.length * circle.amount, circle.currency)} warn>
          <ul className="overflow-hidden rounded-[22px] bg-late-soft">
            {owed.map((o) => (
              <li key={`${o.round}:${o.member.id}`} className="border-b-2 border-page last:border-0">
                <RowButton onClick={() => setSelected(o.member)} label={`${o.member.name}: see their record`}>
                  <span className="min-w-0 flex-1 truncate text-[17px] font-medium">{o.member.name}</span>
                  <span className="shrink-0 text-[14px] font-semibold text-late">Round {o.round + 1}</span>
                </RowButton>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Schedule">
        <ol className="overflow-hidden rounded-[22px] bg-surface">
          {members.map((m, i) => {
            const out = payouts.find((p) => p.round === i)
            const isNow = !complete && i === round
            return (
              <li key={m.id} className="border-b-2 border-page last:border-0">
                <RowButton onClick={() => setSelected(m)} label={`${m.name}: see their record`}>
                  <span className="tnum w-6 shrink-0 text-[14px] font-bold text-ink-faint">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[16px] ${isNow ? 'font-semibold' : ''}`}>{m.name}</span>
                    <span className="tnum block text-[14px] text-ink-faint">
                      {out ? `Collected ${formatMoney(out.amount, circle.currency)}` : formatDay(dueDate(circle, i))}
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

      <p className="mt-10 px-5 text-center text-[14px] text-ink-soft">
        Read-only{data.updatedAt ? ` · updated ${ago(data.updatedAt)}` : ''}
        <br />
        Kept by your organizer with Circle
      </p>

      {selected && <MemberRecord data={data} member={selected} onClose={() => setSelected(null)} />}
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
