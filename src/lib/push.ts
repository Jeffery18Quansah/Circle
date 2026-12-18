// Background Web Push subscriptions and preferences, stored in Supabase.
import { currentUserId, onBeforeSignOut, supabase } from './cloud'
import { isInstalled } from './install'
import type { PushPrefs } from './push-plan'

export type { PushPrefs }

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() || ''

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** True when the app is built with Supabase + a public VAPID key. */
export const pushConfigured = Boolean(supabase && VAPID_PUBLIC_KEY)

/** iOS only supports Web Push once the app is added to the home screen. */
export const needsHomeScreenForPush = isIPhone && !isInstalled()

/** True when this browser can subscribe to Web Push. */
export const pushSupported =
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window

export const DEFAULT_PUSH_PREFS: PushPrefs = { reminders: true, reports: true, payouts: true }

export interface PushState {
  permission: NotificationPermission
  subscribed: boolean
  prefs: PushPrefs
}

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(normalized)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function encodeKey(key: ArrayBuffer | null) {
  if (!key) return ''
  const bytes = new Uint8Array(key)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return reg ? reg.pushManager.getSubscription() : null
}

/** The organizer's time zone, so the server's "due today" matches theirs. */
const timezone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch { return null }
}

/** Links this phone to the signed-in account, and unlinks it from any other account (see 0009_push_safety.sql). */
async function saveSubscriptionToServer(sub: PushSubscription) {
  if (!supabase || !(await currentUserId())) return
  const p256dh = encodeKey(sub.getKey('p256dh'))
  const auth = encodeKey(sub.getKey('auth'))
  if (!p256dh || !auth) throw new Error('This browser returned an incomplete push subscription.')

  const { error } = await supabase.rpc('register_push_subscription', {
    p_endpoint: sub.endpoint, p_p256dh: p256dh, p_auth: auth,
  })
  if (error) throw new Error("Couldn't save notifications on the server. Check your connection.")
}

/** Unlinks this phone from the account and stops its subscription. Called just before signing out. */
async function forgetThisDevice() {
  const sub = await currentSubscription()
  if (!sub) return
  const endpoint = sub.endpoint
  // Stop the browser subscription first: even if the server delete fails offline,
  // the old address is dead and push-send removes it on its next run (410 Gone).
  await sub.unsubscribe().catch(() => {})
  if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
}

/**
 * False when the phone's subscription was made with a different key than this version uses
 * (the keys were changed). Push services then refuse every message (Apple: VapidPkHashMismatch).
 * True when the browser doesn't say which key it used.
 */
function madeWithCurrentKey(sub: PushSubscription) {
  const used = sub.options?.applicationServerKey
  if (!used) return true
  return encodeKey(used) === encodeKey(urlBase64ToUint8Array(VAPID_PUBLIC_KEY).buffer as ArrayBuffer)
}

/** This phone's subscription, replaced first if it was made with an old key. */
async function subscription(reg: ServiceWorkerRegistration) {
  let sub = await reg.pushManager.getSubscription()
  if (sub && !madeWithCurrentKey(sub)) {
    const old = sub.endpoint
    await sub.unsubscribe().catch(() => {})
    if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', old)
    sub = null
  }
  return sub ?? reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
  })
}

export async function loadPushState(): Promise<PushState> {
  const permission: NotificationPermission = pushSupported ? Notification.permission : 'denied'
  const sub = await currentSubscription()
  let prefs = DEFAULT_PUSH_PREFS

  if (supabase && (await currentUserId())) {
    const { data } = await supabase
      .from('push_preferences')
      .select('reminders, reports, payouts')
      .maybeSingle()
    if (data) prefs = { reminders: data.reminders, reports: data.reports, payouts: data.payouts }
  }

  return { permission, subscribed: Boolean(sub && permission === 'granted'), prefs }
}

export async function enablePush(): Promise<PushState> {
  if (!pushConfigured) throw new Error('Notifications are not configured in this build.')
  if (!pushSupported) throw new Error('This browser does not support notifications.')
  const owner_id = await currentUserId()
  if (!supabase || !owner_id) throw new Error('Sign in under Account first to enable notifications.')

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    return { permission, subscribed: false, prefs: DEFAULT_PUSH_PREFS }
  }

  const sub = await subscription(await navigator.serviceWorker.ready)

  await saveSubscriptionToServer(sub)
  // Ensure a preferences row exists with defaults, then keep the time zone current.
  await supabase.from('push_preferences').upsert(
    { owner_id, ...DEFAULT_PUSH_PREFS, updated_at: new Date().toISOString() },
    { onConflict: 'owner_id', ignoreDuplicates: true },
  )
  await supabase.from('push_preferences').update({ timezone: timezone() }).eq('owner_id', owner_id)

  return loadPushState()
}

export async function disablePush(): Promise<PushState> {
  await forgetThisDevice()
  return loadPushState()
}

/** Saves only the settings given, leaving the others as they are. */
export async function savePushPreferences(prefs: Partial<PushPrefs>) {
  const owner_id = await currentUserId()
  if (!supabase || !owner_id) throw new Error('Sign in under Account first.')
  const { error } = await supabase.from('push_preferences').upsert(
    { owner_id, ...prefs, timezone: timezone(), updated_at: new Date().toISOString() },
    { onConflict: 'owner_id' },
  )
  if (error) throw new Error("Couldn't save your notification settings. Check your connection.")
}

export type PushTestResult = 'sent' | 'not_registered' | 'expired' | 'keys_mismatch' | 'keys_missing' | 'failed'

/** Sends a notification to this phone now. `scheduled`: whether the server's daily job is set up. */
export async function sendTestPush(): Promise<{ result: PushTestResult; scheduled: boolean; detail?: string }> {
  if (!supabase) throw new Error('Accounts are not set up in this version.')
  const sub = await currentSubscription()
  if (!sub) return { result: 'not_registered', scheduled: true }
  const { data, error } = await supabase.functions.invoke<{ result: PushTestResult; scheduled: boolean; detail?: string }>('push-test', {
    body: { endpoint: sub.endpoint },
  })
  if (data?.result) return data
  const status = (error?.context as Response | undefined)?.status
  if (status === 404) throw new Error("The test isn't set up on the server yet. Deploy the functions, then try again.")
  throw new Error("Couldn't reach Circle. Check your connection and try again.")
}

/**
 * Call once at startup. Keeps this phone's subscription linked to whoever is signed in,
 * and unlinks it before signing out so the next person doesn't get the previous organizer's alerts.
 */
export function startPush() {
  if (!pushConfigured || !pushSupported || !supabase) return
  onBeforeSignOut(forgetThisDevice)
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
      currentSubscription()
        .then(async (sub) => {
          if (!sub || Notification.permission !== 'granted') return
          // A link made with an old key gets nothing, so swap it for a new one.
          const current = madeWithCurrentKey(sub) ? sub : await subscription(await navigator.serviceWorker.ready)
          return saveSubscriptionToServer(current)
        })
        .catch(() => { /* offline or not ready yet */ })
    }
  })
}
