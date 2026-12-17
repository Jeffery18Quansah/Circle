// Turning automatic texts on and off for a circle. The server does the sending (supabase/functions/sms-send).
import { useEffect, useState } from 'react'
import { currentUserId, supabase } from './cloud'

/**
 * Whether automatic texts are switched on for the whole app (sms_settings in 0007_sms_reminders.sql).
 * False offline or before that's set up, which hides the feature.
 */
export function useSmsAvailable() {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    supabase?.from('sms_settings').select('enabled').maybeSingle()
      .then(({ data }) => setAvailable(data?.enabled === true))
  }, [])
  return available
}

export interface SentSms { id: number; memberId: string; round: number; status: 'sending' | 'sent' | 'failed'; at: number }

export interface AutoSms {
  on: boolean
  organizerName: string
  usedThisMonth: number  // across all of this organizer's circles
  monthlyLimit: number
  recent: SentSms[]      // this circle's, newest first
}

export async function loadAutoSms(circleId: string): Promise<AutoSms> {
  const monthStart = new Date()
  monthStart.setUTCDate(1)
  monthStart.setUTCHours(0, 0, 0, 0)
  const [settings, circles, used, recent] = await Promise.all([
    supabase!.from('sms_settings').select('monthly_limit').single(),
    supabase!.from('sms_circles').select('circle_id, enabled, organizer_name'),
    supabase!.from('sms_messages').select('id').in('status', ['sending', 'sent']).gt('created_at', monthStart.toISOString()),
    supabase!.from('sms_messages').select('id, member_id, round, status, created_at')
      .eq('circle_id', circleId).order('created_at', { ascending: false }).limit(10),
  ])
  for (const r of [settings, circles, used, recent]) if (r.error) throw new Error(r.error.message)
  const mine = circles.data!.find((c) => c.circle_id === circleId)
  return {
    on: mine?.enabled ?? false,
    // First time here: use the name from another circle.
    organizerName: mine?.organizer_name ?? circles.data![0]?.organizer_name ?? '',
    usedThisMonth: used.data!.length,
    monthlyLimit: settings.data!.monthly_limit,
    recent: recent.data!.map((r) => ({ id: r.id, memberId: r.member_id, round: r.round, status: r.status, at: Date.parse(r.created_at) })),
  }
}

export async function saveAutoSms(circleId: string, on: boolean, organizerName: string) {
  const owner_id = await currentUserId()
  const { error } = await supabase!.from('sms_circles').upsert(
    { owner_id, circle_id: circleId, enabled: on, organizer_name: organizerName.trim() },
    { onConflict: 'owner_id,circle_id' },
  )
  if (error) throw new Error("Couldn't save that. Check your connection.")
}
