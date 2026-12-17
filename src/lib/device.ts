// Small wrappers around what the browser offers on a phone: vibration, sharing, saving files and the back button.

// ---------- back button ----------

// Newer than TypeScript's built-in browser types.
declare class CloseWatcher {
  onclose: (() => void) | null
  destroy(): void
}

/**
 * Runs `handler` when the person presses Android's back button (or Escape) instead of leaving the screen.
 * Sheets use it to close. The newest handler goes first. Returns a function that removes it.
 * Browsers without CloseWatcher (Safari, older Chrome) keep their usual back behaviour.
 */
export function pushBackHandler(handler: () => void) {
  if (!('CloseWatcher' in window)) return () => {}
  let watcher: CloseWatcher | undefined
  let removed = false
  const arm = () => {
    watcher = new CloseWatcher()
    watcher.onclose = () => {
      handler()
      // A watcher works once. If the handler's owner is still around (it asked "leave?"), listen again.
      setTimeout(() => { if (!removed) arm() })
    }
  }
  arm()
  return () => {
    removed = true
    watcher?.destroy()
  }
}

// ---------- vibration ----------

// Android vibrates through navigator.vibrate. iPhones have no such call, but Safari (iOS 18 and later)
// gives a short tick when a switch is toggled, so a hidden one is flicked instead. That only works
// straight after a tap, and gives the same tick each time; elsewhere it does nothing.

const HAPTICS_KEY = 'circle.haptics'
let hapticsOn = (() => { try { return localStorage.getItem(HAPTICS_KEY) !== 'off' } catch { return true } })()
export const hapticsEnabled = () => hapticsOn
export function setHapticsEnabled(on: boolean) {
  hapticsOn = on
  try { localStorage.setItem(HAPTICS_KEY, on ? 'on' : 'off') } catch { /* storage unavailable */ }
  if (on) tap()
}

let iPhoneSwitch: HTMLLabelElement | null = null
function tick(count: number) {
  if (!iPhoneSwitch) {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    input.id = 'haptic-switch'
    input.tabIndex = -1
    input.setAttribute('aria-hidden', 'true')
    iPhoneSwitch = document.createElement('label')
    iPhoneSwitch.htmlFor = input.id
    iPhoneSwitch.setAttribute('aria-hidden', 'true')
    iPhoneSwitch.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-9px;top:0'
    iPhoneSwitch.append(input)
    document.body.append(iPhoneSwitch)
  }
  const flick = () => {
    const focused = document.activeElement as HTMLElement | null
    iPhoneSwitch?.click()
    focused?.focus?.({ preventScroll: true }) // never take focus from what the person was using
  }
  flick() // the first one has to run inside the tap itself
  for (let i = 1; i < count; i++) setTimeout(flick, i * 90)
}

function buzz(pattern: number | number[], ticks: number) {
  if (!hapticsOn) return
  if (typeof navigator.vibrate === 'function') navigator.vibrate(pattern)
  else tick(ticks)
}

/** A light tick, for a tap that changes something. */
export const tap = () => buzz(10, 1)
/** Even lighter, for moving between choices (tabs, swipe actions opening). */
export const select = () => buzz(6, 1)
/** Something worked: saved, sent, paid out. */
export const success = () => buzz([15, 60, 25], 2)
/** Something went wrong, or needs care. */
export const warn = () => buzz([30, 50, 30, 50, 30], 3)

// ---------- sharing and files ----------

/** Opens the phone's share sheet, or WhatsApp where there isn't one. */
export async function shareText(text: string) {
  if (navigator.share) {
    try { await navigator.share({ text }) } catch { /* closed without sharing */ }
    return
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
}

/** Opens a WhatsApp chat with one person, message already typed. `number` is digits with country code. */
export function openWhatsApp(number: string, text: string) {
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
}

/** Downloads a text file. */
export function saveTextFile(fileName: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000) // some phones read the file a moment later
}
