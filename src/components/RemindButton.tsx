import { useState } from 'react'
import { createPortal } from 'react-dom'
import { MessageCircle, MessageSquareText } from 'lucide-react'
import type { Member } from '../lib/db'
import { firstName, internationalNumber, personalReminderText, personalTextMessage, type Snapshot } from '../lib/circle'
import { openTextMessage, openWhatsApp, tap } from '../lib/device'
import { getTheme, themeVars } from '../lib/theme'
import { Button, IconButton, Sheet } from './ui'

interface RemindButtonProps { snapshot: Snapshot; member: Member }

/** Reminds one person by WhatsApp or text, message already typed. Hidden when they have no usable number. */
export function RemindButton({ snapshot, member }: RemindButtonProps) {
  const [open, setOpen] = useState(false)
  const number = internationalNumber(member.phone, snapshot.circle.currency)
  if (!number) return null

  const send = (action: () => void) => {
    tap()
    action()
    setOpen(false)
  }

  return (
    <>
      <IconButton label={`Remind ${member.name}`} className="shrink-0 text-(--t-text)" onClick={() => setOpen(true)}>
        <MessageCircle size={20} />
      </IconButton>
      {/* Outside the list, whose moving rows would otherwise trap the sheet. */}
      {createPortal(
        <div style={themeVars(getTheme(snapshot.circle.color))}>
          <Sheet open={open} onClose={() => setOpen(false)} label={`Remind ${member.name}`}>
            <h2 className="font-display text-[24px] font-bold">Remind {firstName(member.name)}</h2>
            <p className="mt-4 whitespace-pre-line rounded-2xl bg-surface p-4 text-[16px]">{personalTextMessage(snapshot, member)}</p>
            <div className="mt-5 flex flex-col gap-2 pb-2">
              <Button onClick={() => send(() => openWhatsApp(number, personalReminderText(snapshot, member)))}>
                <MessageCircle size={18} /> WhatsApp
              </Button>
              <Button variant="secondary" onClick={() => send(() => openTextMessage(number, personalTextMessage(snapshot, member)))}>
                <MessageSquareText size={18} /> Text message
              </Button>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </Sheet>
        </div>,
        document.body,
      )}
    </>
  )
}
