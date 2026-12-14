import { useEffect, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft, BellRing, Check, ChevronRight, FileSpreadsheet, FileText, History, Link2, MoreHorizontal, Pencil,
  RotateCcw, Share2, Trash2,
} from 'lucide-react'
import { db, type Member } from '../lib/db'
import {
  FREQUENCY_LABEL, daysUntil, deleteCircle, dueDate, firstName, formatDay, formatMoney, loadSnapshot, markAllPaid,
  payOut, relativeDue, reminderText, roundSummaryText, startNextCycle, togglePayment, undoMarkAllPaid, undoPayOut,
  type Owed,
} from '../lib/circle'
import { FREE_CIRCLE_LIMIT, countsTowardLimit, usePro } from '../lib/pro'
import { circleSpreadsheet, spreadsheetFileName } from '../lib/export'
import { getMemberLink, memberLinksAvailable } from '../lib/share-links'
import { useAccount } from '../lib/cloud'
import { getTheme, themeVars } from '../lib/theme'
import { goBack } from '../lib/nav'
import {
  cancelCircleReminders, cancelRoundReminder, saveTextFile, scheduleRoundReminder, shareText, success, tap,
} from '../lib/native'
import { Ring } from '../components/Ring'
import { Calabash, PatternBand } from '../components/Art'
import { WhatsAppButton } from '../components/WhatsAppButton'
import { Button, IconButton, MarkPaidButton, Sheet, Toast, useToast } from '../components/ui'
import {
  HistorySheet, MemberLinkSheet, PayoutSheet, ProofButton, ProofSheet, RoundSheet, StatementsSheet, UnmarkSheet, hasProof,
  type PaymentTarget,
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
  const [linkSheet, setLinkSheet] = useState(false)
  const [memberLink, setMemberLink] = useState<string | null>(null)
  const toast = useToast()
  const pro = usePro()
  const account = useAccount()

  const snapshot = useLiveQuery(async () => {
    const circle = await db.circles.get(id)
    return circle ? loadSnapshot(circle) : null
  }, [id])

  // The member link is added to shared messages, so look it up once when signed in.
  useEffect(() => {
    if (!account || !memberLinksAvailable) return
    getMemberLink(id).then(setMemberLink).catch(() => setMemberLink(null))
  }, [account, id])

  if (snapshot === undefined) return null
  if (snapshot === null) {
    return (
      <div className="pt-safe px-5">
        <IconButton label="Back" onClick={() => navigate('/')} className="-ml-2"><ArrowLeft size={22} /></IconButton>
        <p className="mt-10 text-[17px] text-ink-soft">This circle was deleted.</p>
      </div>
    )
  }

  const { circle, members, paidIds, unpaid, owed, payouts } = snapshot
  const theme = getTheme(circle.color)
  const n = members.length
  const complete = circle.status === 'complete'
  const round = Math.min(circle.currentRound, n - 1)
  const recipient = members[round]
  const pot = circle.amount * n
  const due = dueDate(circle, round)
  const allPaid = unpaid.length === 0
  const late = !complete && !allPaid && daysUntil(due) < 0

  const paymentFor = (r: number, memberId: string) =>
    snapshot.payments.find((p) => p.round === r && p.memberId === memberId)

  /** Marks paid or not paid. Asks first when clearing it would throw away proof. */
  const toggleFor = async (r: number, member: Member) => {
    tap()
    if (hasProof(paymentFor(r, member.id))) return setUnmarkFor({ round: r, member })
    await togglePayment(circle, r, member)
  }

  const toggle = (memberId: string) => {
    const member = members.find((m) => m.id === memberId)
    if (!complete && member) toggleFor(circle.currentRound, member)
  }

  const markAll = async () => {
    tap()
    const paidRound = circle.currentRound
    const added = await markAllPaid(circle, paidRound, members)
    toast.show(`Marked ${added.length} paid`, () => undoMarkAllPaid(circle, paidRound, added))
  }

  const exportSpreadsheet = () => {
    saveTextFile(spreadsheetFileName(circle.name), circleSpreadsheet(snapshot), 'text/csv')
      .then((saved) => { if (saved) toast.show('Spreadsheet saved') })
      .catch(() => toast.show("Couldn't save the spreadsheet"))
  }

  const doPayout = async (markEveryonePaid: boolean) => {
    if (paying) return
    setPaying(true)
    setConfirmPayout(false)
    await scrollToRing() // record it once the ring is on screen, so the turn to the next person is seen
    success()
    const paidRound = circle.currentRound
    const added = markEveryonePaid ? await markAllPaid(circle, paidRound, members) : []
    const finished = await payOut(circle, recipient, n)
    if (!finished) await scheduleRoundReminder(circle, paidRound + 1, n, firstName(members[paidRound + 1].name))
    toast.show(`Paid out to ${firstName(recipient.name)}`, async () => {
      await undoPayOut(circle.id, paidRound)
      await undoMarkAllPaid(circle, paidRound, added)
      await cancelRoundReminder(circle.id, paidRound + 1)
    })
    setPaying(false)
  }

  const markLatePaid = async (o: Owed) => {
    tap()
    await togglePayment(circle, o.round, o.member)
    toast.show(`${firstName(o.member.name)} marked paid`, () => togglePayment(circle, o.round, o.member))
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
    const nextId = await startNextCycle(circle, members)
    const next = await db.circles.get(nextId)
    if (next) await scheduleRoundReminder(next, 0, n, firstName(members[0].name))
    setStarting(false)
    navigate(`/c/${nextId}`, { replace: true })
  }

  /** Adds the member link, when there is one, to a message for the group. */
  const withLink = (text: string) => (account && memberLink ? `${text}\n\nSee who has paid: ${memberLink}` : text)

  const share = () => shareText(withLink(roundSummaryText(snapshot)))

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
              {FREQUENCY_LABEL[circle.frequency]} · {formatMoney(circle.amount, circle.currency)} each
            </p>
          </div>

          <section className="mt-5" aria-label="This round">
            <Ring
              members={members}
              paidIds={paidIds}
              recipientPosition={round}
              theme={theme}
              size={310}
              complete={complete}
              onBeadPress={complete ? undefined : toggle}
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
                        {formatMoney(pot, circle.currency)}
                      </div>
                      <div className="mt-1.5 text-[15px] font-bold">to {firstName(recipient.name)}</div>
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

      {owed.length > 0 && (
        <section className="mt-10 px-5" aria-labelledby="owed">
          <SectionTitle id="owed" title="Still owed" detail={formatMoney(owed.length * circle.amount, circle.currency)} warn />
          <ul className="mt-3 overflow-hidden rounded-[22px] bg-late-soft">
            {owed.map((o) => (
              <li key={`${o.round}:${o.member.id}`} className="flex min-h-15 items-center gap-2 border-b-2 border-page py-2 pl-4 pr-3 last:border-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-medium">{o.member.name}</span>
                  <span className="block text-[13px] font-semibold text-late">Round {o.round + 1}</span>
                </span>
                <WhatsAppButton snapshot={snapshot} member={o.member} />
                <MarkPaidButton name={o.member.name} round={o.round} onClick={() => markLatePaid(o)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {complete ? (
        <section className="mt-10 px-5">
          <Button className="w-full" disabled={starting} onClick={nextCycle}>
            <RotateCcw size={18} /> Start next cycle
          </Button>
          <p className="mt-3 text-center text-[14px] text-ink-soft">Same members, same order.</p>
        </section>
      ) : (
        <section className="mt-10 px-5" aria-labelledby="contrib">
          <SectionTitle id="contrib" title="This round" detail={`${paidIds.size} of ${n} paid`} />
          <ul className="mt-3 overflow-hidden rounded-[22px] bg-surface">
            {members.map((m) => {
              const payment = paymentFor(circle.currentRound, m.id)
              const paid = paidIds.has(m.id)
              const isRecipient = m.position === round
              return (
                <li key={m.id} className="flex items-center border-b-2 border-page pr-1 last:border-0">
                  <button
                    onClick={() => toggle(m.id)}
                    aria-pressed={paid}
                    className="flex min-h-15 min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 pr-2 text-left transition active:bg-line"
                  >
                    <span
                      className={`tnum grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold ${
                        isRecipient ? 'bg-(--t-accent) text-(--t-accent-on) ring-2 ring-(--t)' : 'bg-page text-ink-soft'
                      }`}
                      aria-label={`Turn ${m.position + 1}`}
                    >
                      {m.position + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-medium">{m.name}</span>
                      {isRecipient && <span className="block text-[13px] font-semibold text-ink-soft">Collecting</span>}
                    </span>
                    <motion.span
                      layout
                      className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-[14px] font-semibold ${
                        paid ? 'bg-(--t) text-(--t-on)' : late ? 'bg-late-soft text-late' : 'bg-page text-ink-soft'
                      }`}
                    >
                      {paid ? <><Check size={15} strokeWidth={3} /> Paid</> : late ? 'Late' : 'Not yet'}
                    </motion.span>
                  </button>
                  {/* Same-width slot on every row keeps the status badges lined up. */}
                  <span className="grid size-11 shrink-0 place-items-center">
                    {payment ? (
                      <ProofButton payment={payment} name={m.name} onClick={() => setProofFor({ round: circle.currentRound, member: m })} />
                    ) : (
                      <WhatsAppButton snapshot={snapshot} member={m} />
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
          <div className="mt-2 flex items-center justify-between">
            <p className="text-[14px] text-ink-soft">{paidIds.size === 0 ? 'Tap a name when they pay.' : ''}</p>
            {!allPaid && (
              <button onClick={() => setConfirmPayout(true)} className="h-10 rounded-full px-3 text-[15px] font-semibold text-ink active:bg-surface">
                Pay out early
              </button>
            )}
          </div>
        </section>
      )}

      <section className="mt-10 px-5" aria-labelledby="sched">
        <SectionTitle id="sched" title="Schedule" />
        <ol className="mt-4">
          {members.map((m, i) => {
            const out = payouts.find((p) => p.round === i)
            const isNow = !complete && i === round
            const stillOwe = owed.filter((o) => o.round === i).length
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
                  <div className={`text-[16px] ${isNow ? 'font-semibold' : ''} ${out ? 'text-ink-soft' : ''}`}>{m.name}</div>
                  <div className="tnum text-[14px] text-ink-faint">
                    {out ? `Collected ${formatMoney(out.amount, circle.currency)}` : formatDay(dueDate(circle, i))}
                    {isNow && ' · now'}
                    {stillOwe > 0 && <span className="font-semibold text-late"> · {stillOwe} owed</span>}
                  </div>
                </div>
              </>
            )
            return (
              <li key={m.id} className="relative pb-5 last:pb-0">
                {i < n - 1 && (
                  <span className={`absolute left-[11px] top-7 h-[calc(100%-20px)] w-0.5 ${out ? 'bg-(--t)' : 'bg-line'}`} />
                )}
                {out ? (
                  <button
                    onClick={() => setHistoryRound(i)}
                    aria-label={`Round ${i + 1}: see who paid`}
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
              Pay out {formatMoney(pot, circle.currency)} to {firstName(recipient.name)}
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => shareText(withLink(reminderText(circle, unpaid, owed)))}>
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
        onLinkChange={setMemberLink}
      />
      <HistorySheet open={history} onClose={() => setHistory(false)} circleId={circle.id} />
      {/* After RoundSheet, so these open on top of it. */}
      <ProofSheet target={proofFor} onClose={() => setProofFor(null)} snapshot={snapshot} />
      <UnmarkSheet
        target={unmarkFor}
        onClose={() => setUnmarkFor(null)}
        onConfirm={() => {
          if (unmarkFor) togglePayment(circle, unmarkFor.round, unmarkFor.member)
          setUnmarkFor(null)
        }}
      />

      <Sheet open={menu} onClose={() => setMenu(false)} label="More">
        <div className="flex flex-col pb-2">
          <MenuItem onClick={() => { setMenu(false); share() }}><Share2 size={20} /> Share update</MenuItem>
          <MenuItem onClick={() => { setMenu(false); if (pro) setStatements(true); else navigate('/pro') }}>
            <FileText size={20} /> Statements
            {!pro && <span className="ml-auto rounded-full bg-(--t-accent) px-2 py-0.5 text-[12px] font-bold text-(--t-accent-on)">Pro</span>}
          </MenuItem>
          {memberLinksAvailable && (
            <MenuItem onClick={() => { setMenu(false); setLinkSheet(true) }}><Link2 size={20} /> Member link</MenuItem>
          )}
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
              await cancelCircleReminders(circle.id, n)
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
