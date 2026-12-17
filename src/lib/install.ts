// Adding Circle to the home screen, and keeping its data safe there.
import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }

const INSTALLED_KEY = 'circle.installed'
const readInstalledFlag = () => { try { return localStorage.getItem(INSTALLED_KEY) === '1' } catch { return false } }
const writeInstalledFlag = (value: boolean) => {
  try {
    if (value) localStorage.setItem(INSTALLED_KEY, '1')
    else localStorage.removeItem(INSTALLED_KEY)
  } catch { /* storage unavailable */ }
}

let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  (navigator as { standalone?: boolean }).standalone === true

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isAndroid = /Android/i.test(navigator.userAgent)

/** Phones and tablets. The open-the-app prompt is only shown on these; desktop can still install from Settings. */
export const isMobile = isIPhone || isAndroid || /Mobi/i.test(navigator.userAgent)

export type InstallWay = 'button' | 'iphone' | 'android' | null

const way = (): InstallWay => {
  if (isInstalled()) return null
  if (offer) return 'button'
  if (readInstalledFlag()) return null
  if (isIPhone) return 'iphone'
  if (isAndroid) return 'android'
  return null
}

/** How this device can install Circle: one-tap button, iPhone share sheet, Android browser menu, or not at all (null). */
export const useInstallWay = () => useSyncExternalStore(
  (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
  way,
  () => null,
)

/** Shows the browser's install question. Returns whether the person accepted. */
export async function install() {
  if (!offer) return false
  const { outcome } = await offer.prompt()
  offer = null // the browser allows each offer once
  if (outcome === 'accepted') writeInstalledFlag(true)
  changed()
  return outcome === 'accepted'
}

/** Call at startup, before the app renders: the browser's offer can arrive early. */
export function listenForInstall() {
  if (isInstalled()) writeInstalledFlag(true)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    writeInstalledFlag(false)
    offer = e as InstallEvent
    changed()
  })
  window.addEventListener('appinstalled', () => {
    offer = null
    writeInstalledFlag(true)
    changed()
  })
  window.matchMedia('(display-mode: standalone)').addEventListener?.('change', () => {
    if (isInstalled()) writeInstalledFlag(true)
    changed()
  })
}

/** Asks the browser not to clear Circle's records when the phone runs low on space. */
export function keepStorage() {
  navigator.storage?.persist?.().catch(() => { /* not supported */ })
}
