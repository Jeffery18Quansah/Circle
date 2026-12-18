import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft, ArrowUpDown, BellRing, Check, ChevronRight, Coins, FileSpreadsheet, FileText, History, Languages, Link2, MessageSquareText,
  MoreHorizontal, Pencil, Receipt, RotateCcw, Share2, Smartphone, Trash2, X,
} from 'lucide-react'
import { canCollect } from '../lib/online'
import { markSeen, useSeen } from '../lib/news'
import { CollectSheet } from './CollectSheet'
import { db, type Member } from '../lib/db'
import {
  FREQUENCY_LABEL, daysUntil, deleteCircle, dueDate, feeLabel, finalStatementText, firstName, formatDay, formatMoney, getPayment,
  loadSnapshot, markAllPaid, markNotPaid, payOut, payoutSplit, relativeDue, reminderText, restorePayment, ringBeads,
  round2, roundSummaryText, shareCaption, splitOwed, startNextCycle, swapTurns, togglePayment, turnName, undoMarkAllPaid,
  undoPayOut, type Owed,
} from '../lib/circle'
import { FREE_CIRCLE_LIMIT, countsTowardLimit, usePro } from '../lib/pro'
import { circleSpreadsheet, spreadsheetFileName } from '../lib/export'
import { confirmReport, dismissReport, useReports, type PaymentReport } from '../lib/reports'
import { wordsFor } from '../lib/messages'
import { memberLinksAvailable, missingLinkNote, useMemberLink, withMemberLink } from '../lib/share-links'
import { useAccount } from '../lib/cloud'
import { getTheme, themeVars } from '../lib/theme'
import { goBack } from '../lib/nav'
import { saveTextFile, shareText, success, tap, warn } from '../lib/device'
import { Ring } from '../components/Ring'
import { Calabash, PatternBand } from '../components/Art'
import { RemindButton, RemindSheet } from '../components/RemindButton'
import { SwipeHint, SwipeRow, useSwipeHint, type SwipeAction } from '../components/SwipeRow'
import { useSmsAvailable } from '../lib/auto-sms'
import { AutoSmsSheet } from './AutoSmsSheet'
import { Button, IconButton, MarkPaidButton, Sheet, Toast, useToast } from '../components/ui'
import {
  HistorySheet, LanguageSheet, MemberLinkSheet, PaymentSheet, PayoutSheet, ProofButton, ProofSheet, RoundSheet, StatementsSheet,
  SwapSheet, UnmarkSheet, hasProof, type PaymentTarget,
} from './CircleSheets'

export default function CircleDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [confirmPayout, setConfirmPayout] = useState(false)
  const [menu, setMenu] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [statements, setStatements] = useState(false)
  const [historyRound, setHistoryRound] = useState<number | null>(null)
  const [starting, setStarting] = useState(false)
  const [paying, setPaying] = useState(false)
  const [history, setHistory] = useState(false)
  const [proofFor, setProofFor] = useState<PaymentTarget | null>(null)
  const [unmarkFor, setUnmarkFor] = useState<PaymentTarget | null>(null)
  const [paymentFor, setPaymentFor] = useState<PaymentTarget | null>(null)
  const [swapping, setSwapping] = useState(false)
  const [linkSheet, setLinkSheet] = useState(false)
  const [params, setParams] = useSearchParams()
  // Home's "New" card opens the circle with ?collect=1.
  const [collect, setCollect] = useState(() => params.get('collect') === '1')
  const collectSeen = useSeen('collect-menu')
  const [languages, setLanguages] = useState(false)
  const [autoSms, setAutoSms] = useState(false)
  const [remindFor, setRemindFor] = useState<Member | 'choose' | null>(null)
  const [answering, setAnswering] = useState<string | null>(null) // the report being saved
  const toast = useToast()
  const pro = usePro()
  const account = useAccount()
  const smsAvailable = useSmsAvailable()
  const allReports = useReports()
  const swipeHint = useSwipeHint()

  const snapshot = useLiveQuery(async () => {
    const circle = await db.circles.get(id)
    return circle ? loadSnapshot(circle) : null
  }, [id])
  // Only for a circle that's here: never make a link for a deleted one.
  const memberLink = useMemberLink(snapshot ? id : null)

  if (snapshot === undefined) return null
  if (snapshot === null) {
    return (
      <div className="pt-safe px-5">
        <IconButton label="Back" onClick={() => navigate('/')} className="-ml-2"><ArrowLeft size={22} /></IconButton>
        <p className="mt-10 text-[17px] text-ink-soft">This circle was deleted.</p>
      </div>
    )
  }

  const { circle, members, paidIds, unpaid, owed, payouts, ledger } = snapshot
  const theme = getTheme(circle.color)
  const n = ledger.rounds
  const complete = circle.status === 'complete'
  const round = Math.min(circle.currentRound, n - 1)
  const turn = ledger.turns[round]
  const split = payoutSplit(circle, ledger.pot, turn?.holders.length ?? 1)
  const due = dueDate(circle, round)
  const allPaid = unpaid.length === 0
  const late = !complete && !allPaid && daysUntil(due) < 0
  const ring = ringBeads(ledger.turns, paidIds)
  const money = (x: number) => formatMoney(x, circle.currency)
  const recipientName = turn ? turnName(turn, firstName) : '-'
  const { collected, waiting } = splitOwed(ledger, circle.currentRound)
  const reports = allReports.filter((r) => r.circleId === circle.id)
  const upcoming = ledger.turns.filter((t) => t.round >= circle.currentRound)

  const rowFor = (r: number, memberId: string) =>
    snapshot.payments.find((p) => p.round === r && p.memberId === memberId)

  /** The quick tap: pays the rest, or clears a full payment. Asks first when clearing would throw away proof. */
  const toggleFor = async (r: number, member: Member) => {
    tap()
    const d = ledger.due(member, r)
    if (d.balance <= 0 && hasProof(rowFor(r, member.id))) return setUnmarkFor({ round: r, member })
    await togglePayment(circle, r, member)
  }

  const toggle = (memberId: string) => {
    const member = members.find((m) => m.id === memberId)
    if (!complete && member) toggleFor(circle.currentRound, member)
  }

  /** A bead is a turn: tapping it pays (or clears) everyone who holds it. */
  const toggleBead = async (beadId: string) => {
    const t = ledger.turns.find((x) => `turn-${x.round}` === beadId)
    if (!t || complete) return
    const allIn = t.holders.every((h) => paidIds.has(h.id))
    for (const h of t.holders) if (paidIds.has(h.id) === allIn) await toggleFor(circle.currentRound, h)
  }

  const markAll = async () => {
    tap()
    const paidRound = circle.currentRound
    const changed = await markAllPaid(circle, paidRound, members)
    toast.show(`Marked ${changed.length} paid`, () => undoMarkAllPaid(circle, paidRound, changed))
  }

  const exportSpreadsheet = () => {
    saveTextFile(spreadsheetFileName(circle.name), circleSpreadsheet(snapshot), 'text/csv')
    toast.show('Spreadsheet saved')
  }

  const doPayout = async (markEveryonePaid: boolean) => {
    if (paying) return
    setPaying(true)
    setConfirmPayout(false)
    await scrollToRing() // record it once the ring is on screen, so the turn to the next person is seen
    success()
    const paidRound = circle.currentRound
    const changed = markEveryonePaid ? await markAllPaid(circle, paidRound, members) : []
    await payOut(circle)
    toast.show(`Paid out to ${recipientName}`, async () => {
      await undoPayOut(circle.id, paidRound)
      await undoMarkAllPaid(circle, paidRound, changed)
    })
    setPaying(false)
  }

  const markLatePaid = async (o: Owed) => {
    tap()
    const before = await getPayment(circle, o.round, o.member)
    await togglePayment(circle, o.round, o.member)
    toast.show(`${firstName(o.member.name)} marked paid`, () => restorePayment(circle, o.round, o.member, before))
  }

  /** What swiping someone's row offers: chasing while they owe, correcting once they've paid. */
  const swipeActions = (r: number, member: Member, owes: boolean, markPaid: () => void): SwipeAction[] => owes
    ? [
        { label: 'Remind', icon: BellRing, onClick: () => setRemindFor(member) },
        { label: 'Part pay', icon: Coins, onClick: () => setPaymentFor({ round: r, member }) },
        { label: 'Paid', icon: Check, onClick: markPaid, main: true },
      ]
    : [
        { label: 'Proof', icon: Receipt, onClick: () => setProofFor({ round: r, member }) },
        { label: 'Not paid', icon: X, onClick: () => toggleFor(r, member) },
      ]

  const answerReport = async (report: PaymentReport, member: Member | undefined, confirm: boolean) => {
    if (answering) return
    tap()
    setAnswering(report.id)
    try {
      if (confirm && member) {
        await confirmReport(circle, member, report)
        toast.show(`${firstName(member.name)}'s payment recorded`)
      } else {
        await dismissReport(report)
        toast.show('Report dismissed')
      }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Couldn't save that.")
    } finally {
      setAnswering(null)
    }
  }

  const nextCycle = async () => {
    if (starting) return
    setStarting(true)
    toast.clear()
    const used = await db.circles.filter(countsTowardLimit).count()
    if (!pro && used >= FREE_CIRCLE_LIMIT) {
      navigate('/pro')
      return
    }
    const nextId = await startNextCycle(snapshot)
    setStarting(false)
    navigate(`/c/${nextId}`, { replace: true })
  }

  const shareToGroup = (text: string) => {
    shareText(withMemberLink(text, memberLink))
    const note = missingLinkNote(memberLink, account !== null)
    if (note) toast.show(note)
  }
  const share = () => shareToGroup(roundSummaryText(snapshot))

  const canAutoSms = smsAvailable && circle.status === 'active' && !circle.sample
  const openAutoSms = () => { if (pro && account) setAutoSms(true); else navigate('/pro') }

  return (
    <div className="min-h-dvh pb-40" style={themeVars(theme)}>
      <PatternBand theme={theme}>
        <div className="pt-safe pb-8">
          <header className="flex h-12 items-center justify-between px-3">
            <IconButton label="Back" onClick={() => goBack(navigate)}><ArrowLeft size={22} /></IconButton>
            <div className="flex">
              <IconButton label="Share update" onClick={share}><Share2 size={20} /></IconButton>
              <IconButton label="More" onClick={() => setMenu(true)}><MoreHorizontal size={22} /></IconButton>
            </div>
          </header>

          <div className="px-5">
            <h1 className="font-display text-[30px] font-bold leading-[1.08] tracking-tight">{circle.name}</h1>
            <p className="mt-1 text-[15px] font-medium opacity-80">
              {FREQUENCY_LABEL[circle.frequency]} · {money(circle.amount)} each
              {split.fee > 0 && ` · ${feeLabel(circle, circle.currency)} organizer's cut`}
            </p>
          </div>

          <section className="mt-5" aria-label="This round">
            <Ring
              members={ring.beads}
              paidIds={ring.paid}
              recipientPosition={round}
              theme={theme}
              size={310}
              complete={complete}
              onBeadPress={complete ? undefined : toggleBead}
            >
              <div className="max-w-[160px]">
                {complete ? (
                  <>
                    <Calabash size={64} className="mx-auto" />
                    <div className="mt-2 font-display text-[24px] font-bold leading-tight">Complete</div>
                    <div className="mt-1 text-[14px] opacity-80">Everyone has collected</div>
                  </>
                ) : (
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div key={round} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}>
                      <Calabash size={46} className="mx-auto" />
                      <div className="tnum mt-1 text-[13px] font-semibold opacity-75">Round {round + 1} of {n}</div>
                      <div className="tnum font-display text-[34px] font-bold leading-none tracking-tight">
                        {money(ledger.pot)}
                      </div>
                      <div className="mt-1.5 text-[15px] font-bold">to {recipientName}</div>
                      <div className="text-[13px] font-medium opacity-80">
                        {formatDay(due)} · {late ? <span className="rounded bg-late px-1 text-white">{relativeDue(due)}</span> : relativeDue(due)}
                      </div>
                    </motion.div>
                  </AnimatePresence>
                )}
              </div>
            </Ring>
          </section>
        </div>
      </PatternBand>

      {reports.length > 0 && (
        <section className="mt-10 px-5" aria-labelledby="reports">
          <SectionTitle id="reports" title="To confirm" detail="From the member link" />
          <ul className="mt-3 overflow-hidden rounded-[22px] bg-(--t-soft)">
            {reports.map((r) => {
              const member = snapshot.everyone.find((m) => m.id === r.memberId)
              const name = member?.name ?? 'Someone who left'
              return (
                <li key={r.id} className="flex min-h-15 items-center gap-1 border-b-2 border-page py-2 pl-4 pr-2 last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-medium">{name}</span>
                    <span className="tnum block break-words text-[13px] text-ink-soft">
                      {money(r.amount)} · round {r.round + 1}{r.reference && ` · Ref ${r.reference}`}
                    </span>
                  </span>
                  {member && (
                    <button
                      disabled={answering !== null}
                      onClick={() => answerReport(r, member, true)}
                      aria-label={`Confirm ${name}'s payment`}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-(--t) px-4 text-[15px] font-semibold text-(--t-on) disabled:opacity-40"
                    >
                      <Check size={16} strokeWidth={3} aria-hidden /> Confirm
                    </button>
                  )}
                  <IconButton
                    label={`Dismiss ${name}'s report`}
                    disabled={answering !== null}
                    onClick={() => answerReport(r, member, false)}
                    className="shrink-0 text-ink-soft"
                  >
                    <X size={18} />
                  </IconButton>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {[
        // Someone who has had the pot and stops paying is what breaks a circle, so they get their own list.
        { key: 'collected', title: 'Collected, still owes', list: collected, risk: !complete },
        { key: 'owed', title: 'Still owed', list: waiting, risk: false },
      ].map(({ key, title, list, risk }) => list.length > 0 && (
        <section key={key} className="mt-10 px-5" aria-labelledby={key}>
          <SectionTitle id={key} title={title} detail={money(round2(list.reduce((sum, o) => sum + o.balance, 0)))} warn />
          {risk && <p className="mt-1 text-[14px] text-ink-soft">Already had the pot, so chase these first.</p>}
          <ul className="mt-3 overflow-hidden rounded-[22px] bg-late-soft">
            {list.map((o) => (
              <li key={`${o.round}:${o.member.id}`} className="border-b-2 border-page last:border-0">
                <SwipeRow
                  name={o.member.name} actions={swipeActions(o.round, o.member, true, () => markLatePaid(o))}
                  className="flex min-h-15 items-center gap-2 bg-late-soft py-2 pl-4 pr-3"
                >
                  <button className="min-w-0 flex-1 text-left" onClick={() => setPaymentFor({ round: o.round, member: o.member })}>
                    <span className="block truncate text-[17px] font-medium">{o.member.name}</span>
                    <span className="tnum block text-[13px] font-semibold text-late">
                      Round {o.round + 1} · {money(o.balance)}{o.paid > 0 && ` left of ${money(o.due)}`}{o.fine > 0 && ' incl. fine'}
                    </span>
                  </button>
                  <RemindButton snapshot={snapshot} member={o.member} />
                  <MarkPaidButton name={o.member.name} round={o.round} onClick={() => markLatePaid(o)} />
                </SwipeRow>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {complete ? (
        <section className="mt-10 px-5">
          <Button className="w-full" onClick={() => shareText(finalStatementText(snapshot))}>
            <FileText size={18} /> Share final statement
          </Button>
          <Button variant="secondary" className="mt-2 w-full" disabled={starting} onClick={nextCycle}>
            <RotateCcw size={18} /> Start next cycle
          </Button>
          <p className="mt-3 text-center text-[14px] text-ink-soft">Same members, same slots, same order.</p>
        </section>
      ) : (
        <section className="mt-10 px-5" aria-labelledby="contrib">
          <SectionTitle id="contrib" title="This round" detail={`${paidIds.size} of ${members.length} paid`} />
          <SwipeHint what="a name" className="mt-1" />
          <ul className="mt-3 overflow-hidden rounded-[22px] bg-surface">
            {members.map((m, i) => {
              const d = ledger.due(m, circle.currentRound)
              const payment = rowFor(circle.currentRound, m.id)
              const paid = paidIds.has(m.id)
              const part = !paid && d.paid > 0
              const isRecipient = turn?.holders.some((h) => h.id === m.id) ?? false
              const caption = [
                isRecipient && 'Collecting',
                shareCaption(m, ledger.turns, firstName),
                d.base !== circle.amount && `pays ${money(d.base)}`,
                d.fine > 0 && `${money(d.fine)} fine`,
                part && `${money(d.paid)} of ${money(d.due)} paid`,
              ].filter(Boolean).join(' · ')
              return (
                <li key={m.id} className="border-b-2 border-page last:border-0">
                  <SwipeRow
                    name={m.name} actions={swipeActions(circle.currentRound, m, !paid, () => toggle(m.id))}
                    peek={swipeHint && i === 0} className="flex items-center bg-surface pr-1"
                  >
                    <button
                      onClick={() => toggle(m.id)}
                      aria-pressed={paid}
                      className="flex min-h-15 min-w-0 flex-1 items-center gap-2.5 py-2.5 pl-3 pr-1 text-left transition active:bg-line"
                    >
                      {/* The person collecting this round gets the accent mark. */}
                      <span
                        className={`-ml-1 h-8 w-1 shrink-0 rounded-full ${isRecipient ? 'bg-(--t-accent) ring-1 ring-(--t)' : 'bg-transparent'}`}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-medium">{m.name}</span>
                        {caption && <span className="tnum block text-[13px] font-semibold text-ink-soft">{caption}</span>}
                      </span>
                      <motion.span
                        layout
                        className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[14px] font-semibold ${
                          paid ? 'bg-(--t) text-(--t-on)' : late ? 'bg-late-soft text-late' : part ? 'bg-(--t-soft) text-ink' : 'bg-page text-ink-soft'
                        }`}
                      >
                        {paid ? <><Check size={15} strokeWidth={3} /> Paid</> : late ? 'Late' : part ? 'Part' : 'Not yet'}
                      </motion.span>
                    </button>
                    {/* Same-width slot on every row keeps the status badges lined up. */}
                    <span className="grid size-11 shrink-0 place-items-center">
                      {payment && d.paid > 0 ? (
                        <ProofButton payment={payment} name={m.name} onClick={() => setProofFor({ round: circle.currentRound, member: m })} />
                      ) : (
                        <RemindButton snapshot={snapshot} member={m} />
                      )}
                    </span>
                    <IconButton
                      label={`Payment details for ${m.name}`}
                      onClick={() => setPaymentFor({ round: circle.currentRound, member: m })}
                      className="!w-9 shrink-0 text-ink-faint"
                    >
                      <MoreHorizontal size={20} />
                    </IconButton>
                  </SwipeRow>
                </li>
              )
            })}
          </ul>
          <div className="mt-2 flex items-center justify-between">
            <p className="text-[14px] text-ink-soft">{paidIds.size === 0 ? 'Tap a name when they pay in full.' : ''}</p>
            {!allPaid && (
              <button onClick={() => setConfirmPayout(true)} className="h-10 rounded-full px-3 text-[15px] font-semibold text-ink active:bg-surface">
                Pay out early
              </button>
            )}
          </div>
          {canAutoSms && (
            <button onClick={openAutoSms} className="mt-3 flex min-h-15 w-full items-center gap-3 rounded-[22px] bg-surface px-4 py-3 text-left active:bg-line">
              <MessageSquareText size={20} className="shrink-0 text-(--t-text)" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold">Automatic SMS</span>
                <span className="block text-[14px] text-ink-soft">Circle texts people who still owe</span>
              </span>
              {!pro && <ProBadge />}
              <ChevronRight size={18} className="shrink-0 text-ink-faint" aria-hidden />
            </button>
          )}
        </section>
      )}

      <section className="mt-10 px-5" aria-labelledby="sched">
        <div className="flex items-center justify-between">
          <SectionTitle id="sched" title="Schedule" />
          {!complete && upcoming.length >= 2 && (
            <button
              onClick={() => setSwapping(true)}
              className="-mr-2 inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-ink active:bg-surface"
            >
              <ArrowUpDown size={16} /> Swap turns
            </button>
          )}
        </div>
        <ol className="mt-4">
          {ledger.turns.map((t, i) => {
            const out = payouts.find((p) => p.round === t.round)
            const isNow = !complete && t.round === round
            const stillOwe = owed.filter((o) => o.round === t.round).length
            const shared = t.holders.length > 1
            const row = (
              <>
                <span
                  className={`relative z-10 mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${
                    out ? 'bg-(--t) text-(--t-on)' : isNow ? 'bg-(--t-accent) ring-2 ring-(--t)' : 'bg-page ring-2 ring-line'
                  }`}
                >
                  {out && <Check size={13} strokeWidth={3.5} />}
                </span>
                <div className="flex-1 text-left">
                  <div className={`text-[16px] ${isNow ? 'font-semibold' : ''} ${out ? 'text-ink-soft' : ''}`}>{turnName(t)}</div>
                  <div className="tnum text-[14px] text-ink-faint">
                    {out
                      ? `Collected ${money(out.amount)}${shared ? ` (${money(round2(out.amount / t.holders.length))} each)` : ''}`
                      : formatDay(dueDate(circle, t.round))}
                    {isNow && ' · now'}
                    {stillOwe > 0 && <span className="font-semibold text-late"> · {stillOwe} owed</span>}
                  </div>
                </div>
              </>
            )
            return (
              <li key={t.round} className="relative pb-5 last:pb-0">
                {i < n - 1 && (
                  <span className={`absolute left-[11px] top-7 h-[calc(100%-20px)] w-0.5 ${out ? 'bg-(--t)' : 'bg-line'}`} />
                )}
                {out ? (
                  <button
                    onClick={() => setHistoryRound(t.round)}
                    aria-label={`Round ${t.round + 1}: see who paid`}
                    className="-mx-2 flex w-[calc(100%+16px)] gap-4 rounded-xl px-2 transition active:bg-surface"
                  >
                    {row}
                    <ChevronRight size={18} className="mt-1 shrink-0 text-ink-faint" aria-hidden />
                  </button>
                ) : (
                  <div className="flex gap-4">{row}</div>
                )}
              </li>
            )
          })}
        </ol>
      </section>

      {!complete && (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md bg-gradient-to-t from-page via-page to-page/0 px-5 pt-8">
          {allPaid ? (
            <Button className="w-full" disabled={paying} onClick={() => setConfirmPayout(true)}>
              Pay out {money(split.net)} to {recipientName}
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setRemindFor('choose')}>
                <BellRing size={18} /> Remind {unpaid.length}
              </Button>
              <Button variant="secondary" className="!px-5" onClick={markAll}>Mark all paid</Button>
            </div>
          )}
        </div>
      )}

      {/* Sits just above the bottom action bar, which only shows while the circle is running. */}
      <Toast {...toast.props} offset={complete ? 0 : 68} />

      <PayoutSheet open={confirmPayout} onClose={() => setConfirmPayout(false)} snapshot={snapshot} onPayOut={doPayout} />
      <RoundSheet
        round={historyRound}
        onClose={() => setHistoryRound(null)}
        snapshot={snapshot}
        onToggle={toggleFor}
        onProof={(r, member) => setProofFor({ round: r, member })}
      />
      <StatementsSheet open={statements} onClose={() => setStatements(false)} snapshot={snapshot} />
      <MemberLinkSheet
        open={linkSheet}
        onClose={() => setLinkSheet(false)}
        circleId={circle.id}
        circleName={circle.name}
        signedIn={account !== null}
        onSignIn={() => { setLinkSheet(false); navigate('/account') }}
      />
      <CollectSheet
        open={collect}
        onClose={() => { setCollect(false); if (params.has('collect')) setParams({}, { replace: true }) }}
        circleId={circle.id}
        circleName={circle.name}
        currency={circle.currency}
        amount={circle.amount}
        signedIn={account !== null}
        onSignIn={() => { setCollect(false); navigate('/account') }}
      />
      <LanguageSheet open={languages} onClose={() => setLanguages(false)} snapshot={snapshot} />
      <AutoSmsSheet open={autoSms} onClose={() => setAutoSms(false)} snapshot={snapshot} />
      <HistorySheet open={history} onClose={() => setHistory(false)} circleId={circle.id} />
      <SwapSheet
        open={swapping}
        onClose={() => setSwapping(false)}
        snapshot={snapshot}
        onSwapped={(a, b) => { success(); toast.show('Turns swapped', () => swapTurns(circle, a, b)) }}
      />
      <PaymentSheet
        target={paymentFor}
        onClose={() => setPaymentFor(null)}
        snapshot={snapshot}
        onProof={setProofFor}
        onNotPaid={(t) => (hasProof(rowFor(t.round, t.member.id)) ? setUnmarkFor(t) : markNotPaid(circle, t.round, t.member))}
        onRemind={setRemindFor}
        onSaved={(text) => toast.show(text)}
      />
      <RemindSheet
        target={remindFor}
        onClose={() => setRemindFor(null)}
        snapshot={snapshot}
        onGroup={() => shareToGroup(reminderText(snapshot))}
      />
      {/* After RoundSheet, so these open on top of it. */}
      <ProofSheet target={proofFor} onClose={() => setProofFor(null)} snapshot={snapshot} />
      <UnmarkSheet
        target={unmarkFor}
        onClose={() => setUnmarkFor(null)}
        onConfirm={() => {
          if (unmarkFor) markNotPaid(circle, unmarkFor.round, unmarkFor.member)
          setUnmarkFor(null)
        }}
      />

      <Sheet open={menu} onClose={() => setMenu(false)} label="More">
        <div className="flex flex-col pb-2">
          <MenuItem onClick={() => { setMenu(false); share() }}><Share2 size={20} /> Share update</MenuItem>
          <MenuItem onClick={() => { setMenu(false); if (pro) setStatements(true); else navigate('/pro') }}>
            <FileText size={20} /> Statements
            {!pro && <ProBadge />}
          </MenuItem>
          {canAutoSms && (
            <MenuItem onClick={() => { setMenu(false); openAutoSms() }}>
              <MessageSquareText size={20} /> Automatic SMS
              {!pro && <ProBadge />}
            </MenuItem>
          )}
          {canCollect(circle.currency) && !circle.sample && (
            <MenuItem onClick={() => { setMenu(false); markSeen('collect-menu', 'collect-card'); setCollect(true) }}>
              <Smartphone size={20} /> Payments online
              {!collectSeen && <span className="ml-auto rounded-full bg-(--t) px-2 py-0.5 text-[12px] font-bold text-(--t-on)">New</span>}
            </MenuItem>
          )}
          {memberLinksAvailable && (
            <MenuItem onClick={() => { setMenu(false); setLinkSheet(true) }}><Link2 size={20} /> Member link</MenuItem>
          )}
          <MenuItem onClick={() => { setMenu(false); setLanguages(true) }}>
            <Languages size={20} /> Reminder language
            <span className="ml-auto text-[15px] font-normal text-ink-soft">{wordsFor(circle.language).label}</span>
          </MenuItem>
          <MenuItem onClick={() => { setMenu(false); setHistory(true) }}><History size={20} /> History</MenuItem>
          <MenuItem onClick={() => { setMenu(false); exportSpreadsheet() }}><FileSpreadsheet size={20} /> Export spreadsheet</MenuItem>
          <MenuItem onClick={() => { setMenu(false); navigate(`/c/${circle.id}/edit`) }}><Pencil size={20} /> Edit circle</MenuItem>
          <MenuItem danger onClick={() => { setMenu(false); setConfirmDelete(true) }}><Trash2 size={20} /> Delete circle</MenuItem>
        </div>
      </Sheet>

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} label="Delete circle">
        <h2 className="font-display text-[24px] font-bold">Delete {circle.name}?</h2>
        <p className="mt-1.5 text-[16px] text-ink-soft">All its records go too. This can't be undone.</p>
        <div className="mt-6 flex flex-col gap-2 pb-2">
          <Button
            variant="danger"
            onClick={async () => {
              warn()
              await deleteCircle(circle.id)
              navigate('/', { replace: true })
            }}
          >
            Delete circle
          </Button>
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Keep it</Button>
        </div>
      </Sheet>
    </div>
  )
}

/** Scrolls back up to the ring and resolves once it's in view. Instant when reduced motion is on. */
function scrollToRing() {
  return new Promise<void>((resolve) => {
    if (window.scrollY < 40) return resolve()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
    setTimeout(resolve, reduce ? 0 : 450)
  })
}

interface SectionTitleProps { id: string; title: string; detail?: string; warn?: boolean }

function SectionTitle({ id, title, detail, warn = false }: SectionTitleProps) {
  return (
    <div className="flex items-baseline justify-between">
      <h2 id={id} className="font-display text-[21px] font-semibold">{title}</h2>
      {detail && <span className={`tnum text-[15px] ${warn ? 'font-semibold text-late' : 'text-ink-soft'}`}>{detail}</span>}
    </div>
  )
}

const ProBadge = () => (
  <span className="ml-auto rounded-full bg-(--t-accent) px-2 py-0.5 text-[12px] font-bold text-(--t-accent-on)">Pro</span>
)

interface MenuItemProps { onClick: () => void; danger?: boolean; children: ReactNode }

function MenuItem({ onClick, danger = false, children }: MenuItemProps) {
  return (
    <button
      onClick={onClick}
      className={`flex h-14 items-center gap-3 rounded-2xl px-2 text-[17px] font-medium ${danger ? 'text-late active:bg-late-soft' : 'active:bg-surface'}`}
    >
      {children}
    </button>
  )
}
