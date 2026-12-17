// Sending an SMS reminder right now, through supabase/functions/sms-remind and Africa's Talking.
import { supabase } from './cloud'
import { syncNow } from './sync'

/** What happened for one person. Reasons come from the server (0010_sms_on_demand.sql). */
export type SmsOutcome =
  | 'sent' | 'failed' | 'too_soon' | 'limit' | 'not_owing' | 'no_number' | 'need_pro' | 'off' | 'not_set_up'

/** Texts these members what they owe. Throws, with a message to show, when there's no result to go by. */
export async function sendSmsReminders(circleId: string, memberIds: string[], organizer: string) {
  // The server writes the text from the online copy, so that has to be current first.
  if (!supabase || !(await syncNow())) throw new Error("Couldn't save your circle online first, so nothing was sent. Check your connection.")
  const { data, error } = await supabase.functions.invoke<{ results: Record<string, SmsOutcome> }>('sms-remind', {
    body: { circleId, memberIds, organizer },
  })
  if (data) return data.results
  const status = (error?.context as Response | undefined)?.status
  if (status === 401) throw new Error('Sign in again to send SMS.')
  if (status) throw new Error("Couldn't send SMS. Try again in a moment.")
  // No answer, so it may have gone out. The server won't text the same person twice in an hour.
  throw new Error("No answer from Circle, so we can't tell if it went out. Check your connection and try again.")
}
