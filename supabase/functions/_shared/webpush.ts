// Sends Web Push payloads via VAPID and removes expired subscriptions (404/410).
import webpush from 'npm:web-push@3'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

export interface PushSub {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

export interface PushMessage {
  title: string
  body: string
  url: string
  tag?: string
}

let configured = false

export function initWebPush(): string | null {
  if (configured) return null
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')?.trim()
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')?.trim()
  const subject = Deno.env.get('VAPID_SUBJECT')?.trim() || 'mailto:notifications@circle.app'
  if (!publicKey || !privateKey) return 'Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY'
  webpush.setVapidDetails(subject, publicKey, privateKey)
  configured = true
  return null
}

/** Sends one notification to all of an organizer's registered devices. Returns how many succeeded. */
export async function sendPushToSubs(
  db: SupabaseClient,
  subs: PushSub[],
  message: PushMessage,
): Promise<{ sent: number; failed: number; codes: number[]; errors: string[] }> {
  const payload = JSON.stringify(message)
  let sent = 0
  let failed = 0
  const codes: number[] = [] // the push service's answer for each failure, when it gave one
  const errors: string[] = [] // what went wrong, in a few words, for the test notification

  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
      )
      sent++
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode
      if (status) codes.push(status)
      const e = err as { body?: string; message?: string }
      errors.push([status, e.body || e.message].filter(Boolean).join(' ').slice(0, 200))
      if (status === 404 || status === 410) {
        // Subscription expired or revoked: clean it up so future runs don't retry it.
        await db.from('push_subscriptions').delete().eq('id', sub.id)
      } else {
        console.error('Push failed for', sub.id, err)
      }
      failed++
    }
  }))

  return { sent, failed, codes, errors }
}
