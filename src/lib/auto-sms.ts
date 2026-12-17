// Turning automatic texts on and off for a circle. The server does the sending (supabase/functions/sms-send).
import { useEffect, useSyncExternalStore } from 'react'
import { currentUserId, supabase } from './cloud'
import { myName } from './profile'

const KEY = 'circle.smsAvailable'
const listeners = new Set<() => void>()
let asked = false
let available = (() => { try { return supabase !== null && localStorage.getItem(KEY) === '1' } catch { return false } })()

/**
 * Whether SMS is switched on for the whole app (sms_settings in 0007_sms_reminders.sql). False hides it everywhere.
 * Asked once each time the app opens; offline, the last answer stands.
 */
export function useSmsAvailable() {
  useEffect(() => {
    if (asked || !supabase) return
    asked = true
    supabase.from('sms_settings').select('enabled').maybeSingle().then(({ data, error }) => {
      if (error) { asked = false; return }
      available = data?.enabled === true
      try { localStorage.setItem(KEY, available ? '1' : '0') } catch { /* storage unavailable */ }
      listeners.forEach((l) => l())
    })
  }, [])
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => available)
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
    // First time here: use their own name, or the one from another circle.
    organizerName: mine?.organizer_name ?? (myName().slice(0, 18) || circles.data![0]?.organizer_name || ''),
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
