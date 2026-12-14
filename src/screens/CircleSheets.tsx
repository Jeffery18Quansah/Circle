// Bottom sheets used only by the circle screen (CircleDetail).
import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Check, Copy, Link2, Link2Off, Receipt, Send } from 'lucide-react'
import { createMemberLink, getMemberLink, turnOffMemberLink } from '../lib/share-links'
import { db, type Member, type Payment } from '../lib/db'
import {
  dueDate, firstName, formatDay, formatMoney, paymentId, setProof, statementText, takesPartIn, type Snapshot,
} from '../lib/circle'
import { compressImage } from '../lib/photo'
import { shareText } from '../lib/native'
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
  const { circle, members, unpaid } = s
  const round = Math.min(circle.currentRound, members.length - 1)
  const recipient = members[round]
  if (!recipient) return null
  const next = members[round + 1]
  const pot = formatMoney(circle.amount * members.length, circle.currency)

  return (
    <Sheet open={open} onClose={onClose} label="Pay out">
      <PayoutArt />
      <h2 className="mt-4 font-display text-[26px] font-bold">Pay {pot} to {firstName(recipient.name)}?</h2>
      {unpaid.length > 0 ? (
        <p className="mt-1.5 text-[16px] text-ink-soft">
          <strong className="text-ink">{nameList(unpaid.map((m) => firstName(m.name)))}</strong>{' '}
          {unpaid.length === 1 ? "hasn't" : "haven't"} paid yet. They'll stay on the Unpaid list.
        </p>
      ) : (
        <p className="mt-1.5 text-[16px] text-ink-soft">
          {next ? `Next up: ${firstName(next.name)}, round ${round + 2}.` : 'Last round. The circle will be complete.'}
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
  const recipient = s.everyone.find((m) => m.id === payout?.memberId) ?? s.members[r]
  const payments = new Map(s.payments.filter((p) => p.round === r).map((p) => [p.memberId, p]))

  return (
    <Sheet open={round !== null} onClose={onClose} label={`Round ${r + 1}`}>
      <h2 className="font-display text-[24px] font-bold">Round {r + 1}</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        {recipient ? firstName(recipient.name) : 'Paid out'}
        {payout ? `, ${formatMoney(payout.amount, s.circle.currency)} on ${formatDay(new Date(payout.paidAt))}` : `, ${formatDay(dueDate(s.circle, r))}`}
      </p>
      <ul className="mt-4 overflow-hidden rounded-[22px] bg-surface">
        {s.everyone.filter((m) => takesPartIn(m, r)).map((m) => {
          const payment = payments.get(m.id)
          return (
            <li key={m.id} className="flex items-center border-b-2 border-page pr-1 last:border-0">
              <button
                onClick={() => onToggle(r, m)}
                aria-pressed={!!payment}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-2 text-left transition active:bg-line"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-medium">{m.name}</span>
                  <span className={`block truncate text-[13px] ${payment ? 'text-ink-soft' : 'font-semibold text-late'}`}>
                    {payment ? paidCaption(payment) : 'Not paid'}
                  </span>
                </span>
                <span className={`grid size-7 shrink-0 place-items-center rounded-full ${payment ? 'bg-(--t) text-(--t-on)' : 'bg-page ring-2 ring-line'}`}>
                  {payment && <Check size={14} strokeWidth={3} />}
                </span>
              </button>
              {payment && <ProofButton payment={payment} name={m.name} onClick={() => onProof(r, m)} />}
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
const paidCaption = (p: Payment) =>
  [`Paid ${formatDay(new Date(p.paidAt))}`, p.reference && `Ref ${p.reference}`, p.hasPhoto && 'Photo']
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

  if (!payment) {
    return <p className="pb-6 text-[16px] text-ink-soft">{firstName(member.name)} isn't marked paid for round {round + 1}.</p>
  }

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Proof of payment</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        {member.name}, round {round + 1} · {formatMoney(payment.amount ?? s.circle.amount, s.circle.currency)}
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
  onLinkChange: (link: string | null) => void // keeps the circle screen's share messages up to date
}

/** Make, share or turn off the circle's read-only link for members. */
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
  circleId, circleName, signedIn, onSignIn, onLinkChange, onDone,
}: Omit<MemberLinkSheetProps, 'open' | 'onClose'> & { onDone: () => void }) {
  const [state, setState] = useState<LinkState>(signedIn ? { status: 'loading' } : { status: 'ready', link: null })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)

  const load = () => {
    setState({ status: 'loading' })
    getMemberLink(circleId)
      .then((link) => { setState({ status: 'ready', link }); onLinkChange(link) })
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
      .then((link) => { setState({ status: 'ready', link }); onLinkChange(link) })
      .catch((e: Error) => setMessage(e.message))
      .finally(() => setBusy(false))
  }

  const copy = (link: string) => {
    navigator.clipboard?.writeText(link)
      .then(() => setCopied(true))
      .catch(() => setMessage("Couldn't copy. Press and hold the link to copy it."))
  }

  const link = state.status === 'ready' ? state.link : null

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Member link</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        Members can follow the circle from a link: who has paid, the schedule and the history.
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
