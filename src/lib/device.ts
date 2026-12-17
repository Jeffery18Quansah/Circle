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

// Not supported on iPhones, where these do nothing.
export const tap = () => { navigator.vibrate?.(10) }
export const success = () => { navigator.vibrate?.([15, 60, 25]) }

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

/** Opens the phone's SMS app with the message already typed. `number` is digits with country code. */
export function openTextMessage(number: string, text: string) {
  window.location.href = `sms:+${number}?&body=${encodeURIComponent(text)}` // "?&" works on both Android and iPhone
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
