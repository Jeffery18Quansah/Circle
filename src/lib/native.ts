// Thin wrappers around Capacitor plugins, each with a safe web fallback,
// so the same code runs in the browser during development.
import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { Share } from '@capacitor/share'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import type { Circle } from './db'
import { dueDate, firstName, formatMoney, loadAllSnapshots } from './circle'
import { isPro } from './pro'

export const isNative = Capacitor.isNativePlatform()

// ---------- back button ----------

// Open sheets register a close function here, so Android's back button closes
// the top sheet first instead of leaving the screen underneath it.
const backHandlers: (() => void)[] = []

export function pushBackHandler(handler: () => void) {
  backHandlers.push(handler)
  return () => {
    const i = backHandlers.lastIndexOf(handler)
    if (i >= 0) backHandlers.splice(i, 1)
  }
}

/** Call once at startup. Back closes a sheet, then goes back a screen, then leaves the app from Home. */
export function listenForBackButton() {
  if (!isNative) return
  App.addListener('backButton', ({ canGoBack }) => {
    const top = backHandlers[backHandlers.length - 1]
    if (top) return top()
    const onHome = window.location.hash === '' || window.location.hash === '#/'
    if (onHome) return App.exitApp()
    if (canGoBack) window.history.back()
    else window.location.hash = '#/'
  })
}

export async function tap() {
  try { await Haptics.impact({ style: ImpactStyle.Light }) } catch { /* not supported */ }
}

export async function success() {
  try { await Haptics.notification({ type: NotificationType.Success }) } catch { /* not supported */ }
}

/** Opens the share sheet on a phone; on the web falls back to WhatsApp. */
export async function shareText(text: string) {
  if (isNative) {
    await Share.share({ text })
    return
  }
  if (navigator.share) {
    try { await navigator.share({ text }); return } catch { return }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
}

/** Opens a WhatsApp chat with one person, message already typed. `number` is digits with country code. */
export function openWhatsApp(number: string, text: string) {
  const url = `https://wa.me/${number}?text=${encodeURIComponent(text)}`
  // In the app, Capacitor hands links to other sites to the phone, which opens WhatsApp.
  if (isNative) window.location.href = url
  else window.open(url, '_blank', 'noopener')
}

/**
 * Saves a text file. On a phone it opens the share sheet (save to Files, Drive, WhatsApp…);
 * on the web it downloads the file. Returns false if the person closed the share sheet.
 */
export async function saveTextFile(fileName: string, text: string, type = 'application/json') {
  if (isNative) {
    // A webview can't download files, so write it to the app's cache and share it from there.
    const { uri } = await Filesystem.writeFile({
      path: fileName, data: text, directory: Directory.Cache, encoding: Encoding.UTF8,
    })
    try {
      await Share.share({ title: fileName, files: [uri] })
      return true
    } catch {
      return false
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
  return true
}

const notificationId =(circleId: string, round: number) => {
  let h = 0
  for (const ch of `${circleId}:${round}`) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h) % 2_000_000_000
}

/** Reminds the organizer at 9am the day before a collection. A Pro feature; no-op on the web. */
export async function scheduleRoundReminder(c: Circle, round: number, memberCount: number, recipientName: string) {
  if (!isNative || !isPro()) return
  try {
    const perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return
    const at = dueDate(c, round)
    at.setDate(at.getDate() - 1)
    at.setHours(9, 0, 0, 0)
    if (at.getTime() <= Date.now()) return
    await LocalNotifications.schedule({
      notifications: [{
        id: notificationId(c.id, round),
        title: `${c.name}: collection tomorrow`,
        body: `${formatMoney(c.amount * memberCount, c.currency)} goes to ${recipientName}. Check who still has to pay.`,
        schedule: { at },
      }],
    })
  } catch { /* reminders are best-effort */ }
}

export async function cancelAllReminders() {
  if (!isNative) return
  try {
    const { notifications } = await LocalNotifications.getPending()
    if (notifications.length) await LocalNotifications.cancel({ notifications })
  } catch { /* ignore */ }
}

/** Clears all reminders and sets one for each running circle's current round (after a restore or going Pro). */
export async function rescheduleAllReminders() {
  if (!isNative) return
  await cancelAllReminders()
  for (const s of await loadAllSnapshots()) {
    const recipient = s.members[s.circle.currentRound]
    if (s.circle.status === 'active' && recipient) {
      await scheduleRoundReminder(s.circle, s.circle.currentRound, s.members.length, firstName(recipient.name))
    }
  }
}

export async function cancelRoundReminder(circleId: string, round: number) {
  if (!isNative) return
  try {
    await LocalNotifications.cancel({ notifications: [{ id: notificationId(circleId, round) }] })
  } catch { /* ignore */ }
}

export async function cancelCircleReminders(circleId: string, rounds: number) {
  if (!isNative) return
  try {
    await LocalNotifications.cancel({
      notifications: Array.from({ length: rounds }, (_, r) => ({ id: notificationId(circleId, r) })),
    })
  } catch { /* ignore */ }
}
