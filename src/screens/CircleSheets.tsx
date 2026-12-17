// Bottom sheets for the circle screen (CircleDetail). Unpaid uses the payment ones too.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { BellRing, Camera, Check, Copy, Link2, Link2Off, Receipt, Send } from 'lucide-react'
import { createMemberLink, getMemberLink, turnOffMemberLink } from '../lib/share-links'
import { db, type Member, type Payment } from '../lib/db'
import {
  dueDate, feeLabel, firstName, formatDay, formatMoney, paymentId, payoutSplit, personalReminderText,
  recordPayment, setFine, setLanguage, setProof,
  shareCaption, statementText, swapTurns, takesPartIn, turnName, type Snapshot,
} from '../lib/circle'
import { LANGUAGES, WORDS } from '../lib/messages'
import { compressImage } from '../lib/photo'
import { shareText, success, warn } from '../lib/device'
import { CalabashShape, Coin } from '../components/Art'
import { Button, Field, IconButton, Sheet, inputClass } from '../components/ui'

/** One person's payment in one round: what the proof and confirm sheets act on. */
export interface PaymentTarget { round: number; member: Member }

export const hasProof = (p?: Payment) => Boolean(p?.reference || p?.hasPhoto)

/** "Ama", "Ama and Kofi", "Ama, Kofi and Esi" */
const nameList = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

// ---------- payout ----------

interface PayoutSheetProps {
  open: boolean
  onClose: () => void
  snapshot: Snapshot
  onPayOut: (markEveryonePaid: boolean) => void
}

/** Confirms a payout. If some people haven't paid, they stay on the Unpaid list. */
export function PayoutSheet({ open, onClose, snapshot: s, onPayOut }: PayoutSheetProps) {
  const { circle, unpaid, ledger } = s
  const round = Math.min(circle.currentRound, ledger.rounds - 1)
  const turn = ledger.turns[round]
  if (!turn) return null
  const next = ledger.turns[round + 1]
  const split = payoutSplit(circle, ledger.pot, turn.holders.length)
  const money = (x: number) => formatMoney(x, circle.currency)
  const shared = turn.holders.length > 1

  return (
    <Sheet open={open} onClose={onClose} label="Pay out">
      <PayoutArt />
      <h2 className="mt-4 font-display text-[26px] font-bold">Pay {money(split.net)} to {turnName(turn, firstName)}?</h2>
      {(split.fee > 0 || shared) && (
        <dl className="tnum mt-3 space-y-1 rounded-2xl bg-surface p-4 text-[15px]">
          <Row label="Pot" value={money(ledger.pot)} />
          {split.fee > 0 && <Row label={`Organizer's cut (${feeLabel(circle, circle.currency)})`} value={`− ${money(split.fee)}`} />}
          {split.fee > 0 && <Row label="Paid out" value={money(split.net)} strong />}
          {shared && turn.holders.map((h) => <Row key={h.id} label={firstName(h.name)} value={money(split.each)} />)}
        </dl>
      )}
      {unpaid.length > 0 ? (
        <p className="mt-3 text-[16px] text-ink-soft">
          <strong className="text-ink">{nameList(unpaid.map((m) => firstName(m.name)))}</strong>{' '}
          {unpaid.length === 1 ? "hasn't" : "haven't"} paid in full yet. They'll stay on the Unpaid list.
        </p>
      ) : (
        <p className="mt-3 text-[16px] text-ink-soft">
          {next ? `Next up: ${turnName(next, firstName)}, round ${round + 2}.` : 'Last round. The circle will be complete.'}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-2 pb-2">
        {unpaid.length > 0 ? (
          <>
            <Button onClick={() => onPayOut(false)}>Pay out now</Button>
            <Button variant="secondary" onClick={() => onPayOut(true)}>Mark all paid first</Button>
          </>
        ) : (
          <Button onClick={() => onPayOut(false)}>Record payout</Button>
        )}
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </Sheet>
  )
}

/** The pot tipping coins toward the recipient. */
function PayoutArt() {
  return (
    <svg viewBox="0 0 320 120" className="w-full" aria-hidden>
      <rect x={0} y={0} width={320} height={120} rx={22} fill="var(--t-soft)" />
      <g transform="rotate(-16 120 92)">
        <CalabashShape x={120} y={104} w={110} />
      </g>
      <Coin x={196} y={46} r={11} />
      <Coin x={222} y={64} r={10} />
      <Coin x={244} y={40} r={9} />
      <Coin x={262} y={74} r={11} />
      <path d="M180 32 q40 -22 92 10" fill="none" stroke="var(--t)" strokeWidth={3} strokeLinecap="round" strokeDasharray="2 8" />
    </svg>
  )
}

// ---------- a past round ----------

interface RoundSheetProps {
  round: number | null // null hides the sheet
  onClose: () => void
  snapshot: Snapshot
  onToggle: (round: number, member: Member) => void
  onProof: (round: number, member: Member) => void
}

/** Who paid in a finished round. Tapping a name corrects it. */
export function RoundSheet({ round, onClose, snapshot: s, onToggle, onProof }: RoundSheetProps) {
  const r = round ?? 0
  const payout = s.payouts.find((p) => p.round === r)
  const turn = s.ledger.turns[r]
  const payments = new Map(s.payments.filter((p) => p.round === r).map((p) => [p.memberId, p]))
  const money = (x: number) => formatMoney(x, s.circle.currency)

  return (
    <Sheet open={round !== null} onClose={onClose} label={`Round ${r + 1}`}>
      <h2 className="font-display text-[24px] font-bold">Round {r + 1}</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        {turn ? turnName(turn, firstName) : 'Paid out'}
        {payout ? `, ${money(payout.amount)} on ${formatDay(new Date(payout.paidAt))}` : `, ${formatDay(dueDate(s.circle, r))}`}
        {payout?.fee ? ` (after ${money(payout.fee)} fee)` : ''}
      </p>
      <ul className="mt-4 overflow-hidden rounded-[22px] bg-surface">
        {s.everyone.filter((m) => takesPartIn(m, r)).map((m) => {
          const payment = payments.get(m.id)
          const d = s.ledger.due(m, r)
          const full = d.balance <= 0
          return (
            <li key={m.id} className="flex items-center border-b-2 border-page pr-1 last:border-0">
              <button
                onClick={() => onToggle(r, m)}
                aria-pressed={full}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-2 text-left transition active:bg-line"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-medium">{m.name}</span>
                  <span className={`block truncate text-[13px] ${full ? 'text-ink-soft' : 'font-semibold text-late'}`}>
                    {full && payment ? paidCaption(payment, d.fine ? `incl. ${money(d.fine)} fine` : '')
                      : d.paid > 0 ? `${money(d.paid)} of ${money(d.due)} paid`
                      : d.fine ? `Not paid · ${money(d.fine)} fine` : 'Not paid'}
                  </span>
                </span>
                <span className={`grid size-7 shrink-0 place-items-center rounded-full ${full ? 'bg-(--t) text-(--t-on)' : 'bg-page ring-2 ring-line'}`}>
                  {full && <Check size={14} strokeWidth={3} />}
                </span>
              </button>
              {payment && d.paid > 0 && <ProofButton payment={payment} name={m.name} onClick={() => onProof(r, m)} />}
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-center text-[14px] text-ink-soft">Tap a name to correct it.</p>
      <div className="mt-2 pb-2">
        <Button variant="ghost" className="w-full" onClick={onClose}>Done</Button>
      </div>
    </Sheet>
  )
}

/** "Paid 3 Mar · Ref 4471 · Photo" */
const paidCaption = (p: Payment, extra = '') =>
  [`Paid ${formatDay(new Date(p.paidAt))}`, extra, p.reference && `Ref ${p.reference}`, p.hasPhoto && 'Photo']
    .filter(Boolean)
    .join(' · ')

// ---------- proof of payment ----------

interface ProofButtonProps { payment: Payment; name: string; onClick: () => void }

/** The receipt icon on a paid row. Filled in with the circle colour once proof is attached. */
export function ProofButton({ payment, name, onClick }: ProofButtonProps) {
  const added = hasProof(payment)
  return (
    <IconButton
      label={added ? `Proof for ${name}: added` : `Add proof for ${name}`}
      onClick={onClick}
      className={added ? 'text-(--t-text)' : 'text-ink-faint'}
    >
      <Receipt size={20} strokeWidth={added ? 2.5 : 2} />
    </IconButton>
  )
}

interface ProofSheetProps { target: PaymentTarget | null; onClose: () => void; snapshot: Snapshot }

/** A reference number and/or a receipt photo for one payment. */
export function ProofSheet({ target, onClose, snapshot: s }: ProofSheetProps) {
  return (
    <Sheet open={target !== null} onClose={onClose} label="Proof of payment">
      {target && <ProofForm key={`${target.round}:${target.member.id}`} target={target} snapshot={s} onDone={onClose} />}
    </Sheet>
  )
}

interface ProofFormProps { target: PaymentTarget; snapshot: Snapshot; onDone: () => void }

function ProofForm({ target, snapshot: s, onDone }: ProofFormProps) {
  const { round, member } = target
  const id = paymentId(s.circle.id, round, member.id)
  const payment = s.payments.find((p) => p.id === id)
  const [reference, setReference] = useState(payment?.reference ?? '')
  // undefined: keep the saved photo · null: remove it · string: a new photo
  const [photo, setPhoto] = useState<string | null | undefined>(undefined)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const saved = useLiveQuery(() => db.photos.get(id), [id])
  const shown = photo === undefined ? saved?.dataUrl : photo

  const pickPhoto = (file?: File) => {
    if (!file) return
    setMessage('')
    compressImage(file)
      .then(setPhoto)
      .catch((e: Error) => setMessage(e.message))
  }

  const save = () => {
    setSaving(true)
    setProof(s.circle, round, member, { reference, photo })
      .then(onDone)
      .catch((e: Error) => setMessage(e.message))
      .finally(() => setSaving(false))
  }

  const paid = s.ledger.due(member, round).paid
  if (!payment || paid <= 0) {
    return <p className="pb-6 text-[16px] text-ink-soft">{firstName(member.name)} hasn't paid anything for round {round + 1} yet.</p>
  }

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Proof of payment</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        {member.name}, round {round + 1} · {formatMoney(paid, s.circle.currency)}
      </p>

      <div className="mt-5 space-y-5">
        <Field label="Reference" hint="From the mobile money or bank message.">
          <input
            className={inputClass}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="e.g. 4471029384"
            autoComplete="off"
          />
        </Field>

        <div>
          <span className="mb-2 block text-[15px] font-semibold">Receipt photo</span>
          {shown ? (
            <div className="overflow-hidden rounded-2xl bg-surface">
              <img src={shown} alt={`Receipt from ${member.name}, round ${round + 1}`} className="max-h-72 w-full object-contain" />
              <div className="flex">
                <Button variant="ghost" className="flex-1" onClick={() => fileInput.current?.click()}>Change</Button>
                <Button variant="ghost" className="flex-1 !text-late" onClick={() => setPhoto(null)}>Remove</Button>
              </div>
            </div>
          ) : (
            <Button variant="secondary" className="w-full" onClick={() => fileInput.current?.click()}>
              <Camera size={18} /> Add a photo
            </Button>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = '' }}
          />
        </div>
      </div>

      {message && <p role="alert" className="mt-4 text-[15px] font-semibold text-late">{message}</p>}

      <div className="mt-6 flex flex-col gap-2 pb-2">
        <Button disabled={saving} onClick={save}>Save</Button>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </>
  )
}

interface UnmarkSheetProps { target: PaymentTarget | null; onClose: () => void; onConfirm: () => void }

/** Asks before clearing a payment that has proof attached, since the proof goes with it. */
export function UnmarkSheet({ target, onClose, onConfirm }: UnmarkSheetProps) {
  return (
    <Sheet open={target !== null} onClose={onClose} label="Mark not paid">
      {target && (
        <>
          <h2 className="font-display text-[24px] font-bold">Mark {firstName(target.member.name)} not paid?</h2>
          <p className="mt-1.5 text-[16px] text-ink-soft">The proof for round {target.round + 1} will be removed. History keeps a note of it.</p>
          <div className="mt-6 flex flex-col gap-2 pb-2">
            <Button variant="danger" onClick={onConfirm}>Mark not paid</Button>
            <Button variant="ghost" onClick={onClose}>Keep it</Button>
          </div>
        </>
      )}
    </Sheet>
  )
}

// ---------- history ----------

interface HistorySheetProps { open: boolean; onClose: () => void; circleId: string }

const timeOf = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** Every change to the circle, newest first. Lines are only ever added, so nothing quietly disappears. */
export function HistorySheet({ open, onClose, circleId }: HistorySheetProps) {
  const events = useLiveQuery(() => db.events.where('circleId').equals(circleId).reverse().sortBy('at'), [circleId])
  const days: { day: string; items: NonNullable<typeof events> }[] = []
  for (const e of events ?? []) {
    const day = formatDay(new Date(e.at))
    if (days[days.length - 1]?.day !== day) days.push({ day, items: [] })
    days[days.length - 1].items.push(e)
  }

  return (
    <Sheet open={open} onClose={onClose} label="History">
      <h2 className="font-display text-[24px] font-bold">History</h2>
      <p className="mt-1 text-[15px] text-ink-soft">Every change, newest first.</p>
      {events && days.length === 0 && (
        <p className="mt-6 rounded-[22px] bg-surface px-4 py-5 text-[16px] text-ink-soft">
          No changes yet. From now on, every change shows here.
        </p>
      )}
      {days.map(({ day, items }) => (
        <section key={day} className="mt-5">
          <h3 className="text-[14px] font-semibold text-ink-soft">{day}</h3>
          <ul className="mt-2 overflow-hidden rounded-[22px] bg-surface">
            {items.map((e) => (
              <li key={e.id} className="flex gap-3 border-b-2 border-page px-4 py-3 last:border-0">
                <span className="tnum shrink-0 pt-0.5 text-[13px] text-ink-faint">{timeOf(e.at)}</span>
                <span className="text-[15px]">{e.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="mt-4 pb-2">
        <Button variant="ghost" className="w-full" onClick={onClose}>Done</Button>
      </div>
    </Sheet>
  )
}

// ---------- member link ----------

interface MemberLinkSheetProps {
  open: boolean
  onClose: () => void
  circleId: string
  circleName: string
  signedIn: boolean
  onSignIn: () => void
}

/** Make, share or turn off the circle's link for members. */
export function MemberLinkSheet({ open, onClose, ...rest }: MemberLinkSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} label="Member link">
      {/* Mounted only while open, so it checks the link afresh each time. */}
      {open && <MemberLinkBody {...rest} onDone={onClose} />}
    </Sheet>
  )
}

type LinkState = { status: 'loading' } | { status: 'ready'; link: string | null } | { status: 'failed' }

function MemberLinkBody({
  circleId, circleName, signedIn, onSignIn, onDone,
}: Omit<MemberLinkSheetProps, 'open' | 'onClose'> & { onDone: () => void }) {
  const [state, setState] = useState<LinkState>(signedIn ? { status: 'loading' } : { status: 'ready', link: null })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)

  const load = () => {
    setState({ status: 'loading' })
    getMemberLink(circleId)
      .then((link) => setState({ status: 'ready', link }))
      .catch(() => setState({ status: 'failed' }))
  }

  useEffect(() => {
    if (signedIn) load()
    // Once, when the sheet opens (this part is only mounted while it is open).
  }, [])

  const change = (action: () => Promise<string | null>) => {
    setBusy(true)
    setMessage('')
    setCopied(false)
    action()
      .then((link) => setState({ status: 'ready', link }))
      .catch((e: Error) => setMessage(e.message))
      .finally(() => setBusy(false))
  }

  const copy = (link: string) => {
    navigator.clipboard?.writeText(link)
      .then(() => { success(); setCopied(true) })
      .catch(() => setMessage("Couldn't copy. Press and hold the link to copy it."))
  }

  const link = state.status === 'ready' ? state.link : null

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Member link</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        Members can follow the circle from a link: who has paid, the schedule and the history.
        They can also tell you when they've paid, and you confirm it.
        Phone numbers, photos and references stay private.
      </p>

      <div className="mt-5" aria-live="polite">
        {!signedIn ? (
          <>
            <p className="rounded-2xl bg-surface p-4 text-[15px]">Sign in first, so the circle is saved online where members can see it.</p>
            <Button className="mt-4 w-full" onClick={onSignIn}>Sign in</Button>
          </>
        ) : state.status === 'loading' ? (
          <p className="rounded-2xl bg-surface p-4 text-[15px] text-ink-soft">Checking for a link…</p>
        ) : state.status === 'failed' ? (
          <>
            <p className="rounded-2xl bg-late-soft p-4 text-[15px] font-medium text-late">Couldn't check the link. Check your connection.</p>
            <Button variant="secondary" className="mt-4 w-full" onClick={load}>Try again</Button>
          </>
        ) : link ? (
          <>
            <p className="select-all break-all rounded-2xl bg-surface p-4 text-[15px] font-medium">{link}</p>
            <div className="mt-4 flex flex-col gap-2">
              <Button onClick={() => shareText(`Follow ${circleName} here, see who has paid and when you collect:\n${link}`)}>
                <Send size={18} /> Send to members
              </Button>
              <Button variant="secondary" onClick={() => copy(link)}>
                {copied ? <><Check size={18} /> Copied</> : <><Copy size={18} /> Copy link</>}
              </Button>
              <Button
                variant="ghost"
                className="!text-late"
                disabled={busy}
                onClick={() => change(() => turnOffMemberLink(circleId).then(() => null))}
              >
                <Link2Off size={18} /> Turn off link
              </Button>
            </div>
            <p className="mt-2 text-center text-[14px] text-ink-soft">Turning it off stops it at once. You can make a new one.</p>
          </>
        ) : (
          <Button className="w-full" disabled={busy} onClick={() => change(() => createMemberLink(circleId))}>
            <Link2 size={18} /> Make a link
          </Button>
        )}
      </div>

      {message && <p role="alert" className="mt-4 text-[15px] font-semibold text-late">{message}</p>}

      <div className="mt-4 pb-2">
        <Button variant="ghost" className="w-full" onClick={onDone}>Done</Button>
      </div>
    </>
  )
}

// ---------- reminder language ----------

interface LanguageSheetProps { open: boolean; onClose: () => void; snapshot: Snapshot }

/** Picks the language of the reminders an organizer sends by hand, with an example to check first. */
export function LanguageSheet({ open, onClose, snapshot: s }: LanguageSheetProps) {
  const chosen = s.circle.language ?? 'en'
  const example = s.unpaid[0] ?? s.members[0]
  return (
    <Sheet open={open} onClose={onClose} label="Reminder language">
      <h2 className="font-display text-[24px] font-bold">Reminder language</h2>
      <p className="mt-1 text-[15px] text-ink-soft">For the reminders you send yourself. The app stays in English.</p>
      <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Language">
        {LANGUAGES.map((l) => (
          <button
            key={l} role="radio" aria-checked={chosen === l} onClick={() => setLanguage(s.circle.id, l)}
            className={`h-11 rounded-full px-5 text-[16px] font-semibold transition ${chosen === l ? 'bg-(--t) text-(--t-on)' : 'bg-surface'}`}
          >
            {WORDS[l].label}
          </button>
        ))}
      </div>
      {example && (
        <>
          <h3 className="mt-6 text-[14px] font-semibold text-ink-soft">Example</h3>
          <p className="mt-2 whitespace-pre-line rounded-2xl bg-surface p-4 text-[16px]">{personalReminderText(s, example)}</p>
        </>
      )}
      <div className="mt-4 pb-2">
        <Button variant="ghost" className="w-full" onClick={onClose}>Done</Button>
      </div>
    </Sheet>
  )
}

// ---------- statements ----------

interface StatementsSheetProps { open: boolean; onClose: () => void; snapshot: Snapshot }

/** Pick a member to send them their own record. */
export function StatementsSheet({ open, onClose, snapshot: s }: StatementsSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} label="Member statements">
      <h2 className="font-display text-[24px] font-bold">Statements</h2>
      <p className="mt-1 text-[15px] text-ink-soft">Send someone their own record.</p>
      <ul className="mt-4 overflow-hidden rounded-[22px] bg-surface">
        {s.members.map((m) => (
          <li key={m.id} className="border-b-2 border-page last:border-0">
            <button
              onClick={() => shareText(statementText(s, m))}
              aria-label={`Send ${m.name} their statement`}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition active:bg-line"
            >
              <span className="min-w-0 flex-1 truncate text-[16px] font-medium">{m.name}</span>
              <Send size={18} className="text-ink-soft" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 pb-2">
        <Button variant="ghost" className="w-full" onClick={onClose}>Done</Button>
      </div>
    </Sheet>
  )
}

// ---------- one person's payment ----------

/** A label and an amount on one line, for the small money breakdowns. */
function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'font-semibold text-ink' : 'text-ink-soft'}`}>
      <dt>{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  )
}

interface PaymentSheetProps {
  target: PaymentTarget | null
  onClose: () => void
  snapshot: Snapshot
  onProof: (target: PaymentTarget) => void
  onNotPaid: (target: PaymentTarget) => void
  onRemind: (member: Member) => void
  onSaved: (message: string) => void
}

/** Pay the rest, record part of it, add a late fine, or attach proof. */
export function PaymentSheet({ target, onClose, snapshot: s, ...rest }: PaymentSheetProps) {
  return (
    <Sheet open={target !== null} onClose={onClose} label="Payment">
      {target && <PaymentForm key={`${target.round}:${target.member.id}`} target={target} snapshot={s} onDone={onClose} {...rest} />}
    </Sheet>
  )
}

/** Keeps only digits and one decimal point. */
const moneyInput = (v: string) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')

function PaymentForm({
  target, snapshot: s, onDone, onProof, onNotPaid, onRemind, onSaved,
}: Omit<PaymentSheetProps, 'target' | 'onClose'> & { target: PaymentTarget; onDone: () => void }) {
  const { round, member } = target
  const c = s.circle
  const d = s.ledger.due(member, round)
  const money = (x: number) => formatMoney(x, c.currency)
  const [part, setPart] = useState('')
  const [fine, setFineAmount] = useState(d.fine ? String(d.fine) : '')
  const [note, setNote] = useState(s.payments.find((p) => p.id === paymentId(c.id, round, member.id))?.fineNote ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const caption = shareCaption(member, s.ledger.turns, firstName)

  const run = (action: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setMessage('')
    action()
      .then(() => { success(); onSaved(done); onDone() })
      .catch((e: Error) => { warn(); setMessage(e.message) })
      .finally(() => setBusy(false))
  }

  const partAmount = Number(part)
  const fineAmount = Number(fine)

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">{member.name}</h2>
      <p className="mt-1 text-[15px] text-ink-soft">Round {round + 1}{caption ? ` · ${caption}` : ''}</p>

      <dl className="tnum mt-4 space-y-1 rounded-2xl bg-surface p-4 text-[15px]">
        <Row label="Contribution" value={money(d.base)} />
        {d.fine > 0 && <Row label="Fine" value={money(d.fine)} />}
        <Row label="Paid" value={money(d.paid)} />
        <Row label={d.balance < 0 ? 'Paid extra' : 'Still to pay'} value={money(Math.abs(d.balance))} strong />
      </dl>

      <div className="mt-5 space-y-5">
        {d.balance > 0 && (
          <Button className="w-full" disabled={busy} onClick={() => run(() => recordPayment(c, round, member, d.balance), `${firstName(member.name)} paid in full`)}>
            Paid the rest · {money(d.balance)}
          </Button>
        )}
        {d.balance > 0 && (
          <Button variant="secondary" className="!mt-2 w-full" onClick={() => { onDone(); onRemind(member) }}>
            <BellRing size={18} /> Remind {firstName(member.name)}
          </Button>
        )}

        <Group title="Record a part payment">
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault()
            if (partAmount > 0) run(() => recordPayment(c, round, member, partAmount), `${money(partAmount)} recorded for ${firstName(member.name)}`)
          }}>
            <input
              className={`${inputClass} tnum`} inputMode="decimal" value={part} placeholder="Amount"
              onChange={(e) => setPart(moneyInput(e.target.value))} aria-label="Part payment amount"
            />
            <Button type="submit" variant="secondary" className="!px-5" disabled={busy || !(partAmount > 0)}>Add</Button>
          </form>
        </Group>

        <Group title="Late fine" hint="Adds to what they owe for this round. Goes to the organizer.">
          <form className="space-y-2" onSubmit={(e) => {
            e.preventDefault()
            run(() => setFine(c, round, member, fineAmount, note), fineAmount > 0 ? 'Fine saved' : 'Fine removed')
          }}>
            <div className="flex gap-2">
              <input
                className={`${inputClass} tnum`} inputMode="decimal" value={fine} placeholder="Amount"
                onChange={(e) => setFineAmount(moneyInput(e.target.value))} aria-label="Fine amount"
              />
              <Button type="submit" variant="secondary" className="!px-5" disabled={busy || (!(fineAmount > 0) && !d.fine)}>
                {fineAmount > 0 || !d.fine ? 'Save' : 'Remove'}
              </Button>
            </div>
            <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional)" aria-label="Fine reason" />
          </form>
        </Group>
      </div>

      {message && <p role="alert" className="mt-4 text-[15px] font-semibold text-late">{message}</p>}

      <div className="mt-6 flex flex-col gap-2 pb-2">
        {d.paid > 0 && (
          <>
            <Button variant="secondary" onClick={() => { onDone(); onProof(target) }}><Receipt size={18} /> Proof of payment</Button>
            <Button variant="ghost" className="!text-late" onClick={() => { onDone(); onNotPaid(target) }}>Mark not paid</Button>
          </>
        )}
        <Button variant="ghost" onClick={onDone}>Close</Button>
      </div>
    </>
  )
}

/** A titled group of controls (not a <label>, since it holds a whole form). */
function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <span className="mb-2 block text-[15px] font-semibold text-ink">{title}</span>
      {children}
      {hint && <span className="mt-2 block text-[14px] text-ink-soft">{hint}</span>}
    </div>
  )
}

// ---------- swapping turns ----------

interface SwapSheetProps { open: boolean; onClose: () => void; snapshot: Snapshot; onSwapped: (a: number, b: number) => void }

/** Pick two turns still to come and swap who collects in them. */
export function SwapSheet({ open, onClose, snapshot: s, onSwapped }: SwapSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} label="Swap turns">
      {open && <SwapForm snapshot={s} onDone={onClose} onSwapped={onSwapped} />}
    </Sheet>
  )
}

function SwapForm({ snapshot: s, onDone, onSwapped }: { snapshot: Snapshot; onDone: () => void; onSwapped: SwapSheetProps['onSwapped'] }) {
  const [first, setFirst] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const upcoming = s.ledger.turns.filter((t) => t.round >= s.circle.currentRound)

  const pick = (round: number) => {
    if (first === null) return setFirst(round)
    if (first === round) return setFirst(null)
    swapTurns(s.circle, first, round)
      .then(() => { onSwapped(first, round); onDone() })
      .catch((e: Error) => setMessage(e.message))
  }

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Swap turns</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        {first === null ? 'Pick the first turn.' : `Now pick who swaps with ${turnName(s.ledger.turns.find((t) => t.round === first), firstName)}.`}
      </p>
      <ul className="mt-4 overflow-hidden rounded-[22px] bg-surface">
        {upcoming.map((t) => (
          <li key={t.round} className="border-b-2 border-page last:border-0">
            <button
              onClick={() => pick(t.round)}
              aria-pressed={first === t.round}
              className={`flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition active:bg-line ${first === t.round ? 'bg-(--t-soft)' : ''}`}
            >
              <span className="tnum grid size-8 shrink-0 place-items-center rounded-full bg-page text-[13px] font-bold text-ink-soft">{t.round + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-medium">{turnName(t)}</span>
                <span className="block text-[13px] text-ink-soft">{formatDay(dueDate(s.circle, t.round))}</span>
              </span>
              {first === t.round && <Check size={18} className="text-(--t-text)" />}
            </button>
          </li>
        ))}
      </ul>
      {message && <p role="alert" className="mt-4 text-[15px] font-semibold text-late">{message}</p>}
      <div className="mt-4 pb-2">
        <Button variant="ghost" className="w-full" onClick={onDone}>Cancel</Button>
      </div>
    </>
  )
}
