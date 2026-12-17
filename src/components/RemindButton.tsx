import { useState } from 'react'
import { createPortal } from 'react-dom'
import { BellRing, ChevronRight, MessageCircle, MessageSquareText, Share2, Users } from 'lucide-react'
import type { Member } from '../lib/db'
import {
  firstName, formatMoney, internationalNumber, personalReminderText, round2, savePhone, type Snapshot,
} from '../lib/circle'
import { useSmsAvailable } from '../lib/auto-sms'
import { useMemberLink, withMemberLink } from '../lib/share-links'
import { useMyName } from '../lib/profile'
import { remindSms, smsNumber } from '../lib/sms'
import { openWhatsApp, shareText, tap } from '../lib/device'
import { getTheme, themeVars } from '../lib/theme'
import { SmsSend } from './SmsSend'
import { Button, Field, IconButton, Sheet, inputClass } from './ui'

interface RemindButtonProps { snapshot: Snapshot; member: Member }

/** Opens the reminder sheet for one person. */
export function RemindButton({ snapshot, member }: RemindButtonProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton label={`Remind ${member.name}`} className="shrink-0 text-(--t-text)" onClick={() => setOpen(true)}>
        <BellRing size={20} />
      </IconButton>
      <RemindSheet target={open ? member : null} onClose={() => setOpen(false)} snapshot={snapshot} />
    </>
  )
}

interface RemindSheetProps {
  target: Member | 'choose' | null  // 'choose' lists everyone who owes; null hides the sheet
  onClose: () => void
  snapshot: Snapshot
  onGroup?: () => void              // shares the message for the whole group, from the list
}

/** Reminds one person by SMS (sent for you) or WhatsApp (message already typed), or first asks who to remind. */
export function RemindSheet({ target, onClose, snapshot, onGroup }: RemindSheetProps) {
  // Outside the list, whose moving rows would otherwise trap the sheet.
  return createPortal(
    <div style={themeVars(getTheme(snapshot.circle.color))}>
      <Sheet open={target !== null} onClose={onClose} label={target && target !== 'choose' ? `Remind ${target.name}` : 'Send a reminder'}>
        {target === 'choose' ? <Choose snapshot={snapshot} onDone={onClose} onGroup={onGroup} />
          : target && <RemindPerson snapshot={snapshot} memberId={target.id} onDone={onClose} />}
      </Sheet>
    </div>,
    document.body,
  )
}

function Choose({ snapshot: s, onDone, onGroup }: { snapshot: Snapshot; onDone: () => void; onGroup?: () => void }) {
  const [chosen, setChosen] = useState<string | null>(null) // a member's id
  const [all, setAll] = useState(false)
  const smsOn = useSmsAvailable()
  if (chosen) return <RemindPerson snapshot={s} memberId={chosen} onDone={onDone} />

  // What each person owes in total: this round and earlier ones.
  const owing = new Map<string, { member: Member; amount: number }>()
  for (const d of [...s.ledger.thisRound.filter((x) => x.balance > 0), ...s.owed]) {
    const amount = round2((owing.get(d.member.id)?.amount ?? 0) + d.balance)
    owing.set(d.member.id, { member: d.member, amount })
  }
  const people = [...owing.values()].map((o) => o.member)
  const reachable = people.filter((m) => smsNumber(m.phone, s.circle.currency))
  if (all) return <SmsAll snapshot={s} people={reachable} without={people.filter((m) => !reachable.includes(m))} onDone={onDone} />

  const row = 'flex min-h-15 w-full items-center gap-3 px-4 py-2 text-left active:bg-line'

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Who do you want to remind?</h2>
      <div className="mt-4 overflow-hidden rounded-[22px] bg-(--t-soft) font-semibold">
        {smsOn && reachable.length > 1 && (
          <button onClick={() => setAll(true)} className={`${row} border-b-2 border-page last:border-0`}>
            <MessageSquareText size={20} className="shrink-0" aria-hidden />
            <span className="flex-1 text-[17px]">SMS {reachable.length} people</span>
            <ChevronRight size={18} className="shrink-0 text-ink-faint" aria-hidden />
          </button>
        )}
        {onGroup && (
          <button onClick={() => { tap(); onDone(); onGroup() }} className={row}>
            <Users size={20} className="shrink-0" aria-hidden />
            <span className="flex-1 text-[17px]">Post in the group chat</span>
            <ChevronRight size={18} className="shrink-0 text-ink-faint" aria-hidden />
          </button>
        )}
      </div>
      <ul className="mt-3 overflow-hidden rounded-[22px] bg-surface">
        {[...owing.values()].map(({ member, amount }) => (
          <li key={member.id} className="border-b-2 border-page last:border-0">
            <button onClick={() => setChosen(member.id)} className={row}>
              <span className="min-w-0 flex-1 truncate text-[17px] font-medium">{member.name}</span>
              <span className="tnum shrink-0 text-[15px] text-ink-soft">{formatMoney(amount, s.circle.currency)}</span>
              <ChevronRight size={18} className="shrink-0 text-ink-faint" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <Button variant="ghost" className="mt-3 mb-2 w-full" onClick={onDone}>Cancel</Button>
    </>
  )
}

/** Confirms before texting everyone who owes. */
function SmsAll({ snapshot: s, ...now }: { snapshot: Snapshot; people: Member[]; without: Member[]; onDone: () => void }) {
  const [organizer, setOrganizer] = useState(useMyName())
  // Fixed while open, so a payment coming in doesn't change who this is about.
  const [{ people, without }] = useState(now)
  const example = remindSms(s.circle, s.everyone, s.payments, organizer, people[0].id)

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">SMS {people.length} people</h2>
      <p className="mt-1 text-[16px] text-ink-soft">{people.map((m) => m.name).join(', ')}</p>
      {without.length > 0 && (
        <p className="mt-2 text-[15px]"><span className="font-semibold">No Ghana mobile number: </span>{without.map((m) => m.name).join(', ')}</p>
      )}
      {typeof example === 'object' && <p className="mt-4 rounded-2xl bg-surface p-4 text-[16px]">{example.text}</p>}
      <div className="mt-5">
        <SmsSend snapshot={s} memberIds={people.map((m) => m.id)} label={`Send ${people.length} SMS`} organizer={organizer} onOrganizer={setOrganizer} />
      </div>
      <Button variant="ghost" className="mt-2 mb-2 w-full" onClick={now.onDone}>Close</Button>
    </>
  )
}

function RemindPerson({ snapshot: s, memberId, onDone }: { snapshot: Snapshot; memberId: string; onDone: () => void }) {
  const member = s.everyone.find((m) => m.id === memberId)
  const [phone, setPhone] = useState(member?.phone ?? '')
  const [failed, setFailed] = useState(false)
  const smsOn = useSmsAvailable()
  const memberLink = useMemberLink(s.circle.id)
  const [organizer, setOrganizer] = useState(useMyName())
  if (!member) return null

  const currency = s.circle.currency
  const number = internationalNumber(member.phone, currency)
  const sms = smsOn ? remindSms(s.circle, s.everyone, s.payments, organizer, member.id) : null
  const canSms = sms !== null && typeof sms === 'object'
  const send = (action: () => void) => {
    tap()
    action()
    onDone()
  }

  return (
    <>
      <h2 className="font-display text-[24px] font-bold">Remind {firstName(member.name)}</h2>
      <p className="mt-4 whitespace-pre-line rounded-2xl bg-surface p-4 text-[16px]">{canSms ? sms.text : personalReminderText(s, member).replace(/\*/g, '')}</p>

      {number ? (
        <div className="mt-5 flex flex-col gap-2">
          {canSms && <SmsSend snapshot={s} memberIds={[member.id]} label="Send SMS" organizer={organizer} onOrganizer={setOrganizer} />}
          <Button variant={canSms ? 'secondary' : 'primary'} onClick={() => send(() => openWhatsApp(number, withMemberLink(personalReminderText(s, member), memberLink)))}>
            <MessageCircle size={18} /> WhatsApp
          </Button>
          {sms === 'no_number' && <p className="text-center text-[14px] text-ink-soft">SMS only works with Ghana mobile numbers.</p>}
        </div>
      ) : (
        <form
          className="mt-5 space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            savePhone(s.circle, member, phone).catch(() => setFailed(true))
          }}
        >
          <Field
            label={`${firstName(member.name)}'s phone number`}
            hint={internationalNumber('0241234567', currency)
              ? 'Add it once to send an SMS or WhatsApp.'
              : 'Start with + and the country code. Add it once to send an SMS or WhatsApp.'}
          >
            <input className={inputClass} type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" disabled={!internationalNumber(phone, currency)}>Save number</Button>
          {failed && <p role="alert" className="text-[15px] font-semibold text-late">Couldn't save that. Try again.</p>}
        </form>
      )}

      <div className="mt-2 flex flex-col gap-2 pb-2">
        {!number && (
          <Button variant="secondary" onClick={() => send(() => shareText(withMemberLink(personalReminderText(s, member), memberLink)))}>
            <Share2 size={18} /> Share another way
          </Button>
        )}
        <Button variant="ghost" onClick={onDone}>Close</Button>
      </div>
    </>
  )
}
