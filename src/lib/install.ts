// Adding Circle to the home screen, and keeping its data safe there.
import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }

let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export type InstallWay = 'button' | 'iphone' | null

const way = (): InstallWay => (isInstalled() ? null : offer ? 'button' : isIPhone ? 'iphone' : null)

/** How this phone can install Circle: with a button, by hand on an iPhone, or not at all (null). */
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
  changed()
  return outcome === 'accepted'
}

/** Call at startup, before the app renders: the browser's offer can arrive early. */
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    offer = e as InstallEvent
    changed()
  })
  window.addEventListener('appinstalled', () => { offer = null; changed() })
}

/** Asks the browser not to clear Circle's records when the phone runs low on space. */
export function keepStorage() {
  navigator.storage?.persist?.().catch(() => { /* not supported */ })
}
