import { MessageCircle } from 'lucide-react'
import type { Member } from '../lib/db'
import { personalReminderText, whatsappNumber, type Snapshot } from '../lib/circle'
import { openWhatsApp, tap } from '../lib/native'
import { IconButton } from './ui'

interface WhatsAppButtonProps { snapshot: Snapshot; member: Member }

/** Opens a WhatsApp chat with one person, reminder already typed. Hidden when they have no usable number. */
export function WhatsAppButton({ snapshot, member }: WhatsAppButtonProps) {
  const number = whatsappNumber(member.phone, snapshot.circle.currency)
  if (!number) return null
  return (
    <IconButton
      label={`Message ${member.name} on WhatsApp`}
      className="shrink-0 text-(--t-text)"
      onClick={() => { tap(); openWhatsApp(number, personalReminderText(snapshot, member)) }}
    >
      <MessageCircle size={20} />
    </IconButton>
  )
}
