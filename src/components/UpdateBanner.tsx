import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

/**
 * Sets up offline use, and offers a new version when there is one.
 * It never reloads by itself, so nobody loses a half-filled form.
 */
export function UpdateBanner() {
  const [ready, setReady] = useState(false)
  const update = useRef<(() => Promise<void>) | undefined>(undefined)

  useEffect(() => {
    if (update.current) return
    update.current = registerSW({
      onNeedRefresh: () => setReady(true),
      onRegisteredSW: (_url, registration) => {
        // An installed app can stay open for days, so also look when it's reopened.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && navigator.onLine) registration?.update().catch(() => {})
        })
      },
    })
  }, [])

  if (!ready) return null
  return (
    <div role="status" className="pt-safe fixed inset-x-0 top-0 z-40 mx-auto max-w-md px-5">
      <div className="flex min-h-13 items-center gap-2 rounded-2xl bg-ink py-1.5 pl-4 pr-1.5 text-page shadow-[0_12px_28px_-10px_rgba(0,0,0,.5)]">
        <span className="flex-1 text-[15px] font-medium">New version ready</span>
        <button onClick={() => setReady(false)} className="h-10 rounded-xl px-3 text-[15px] font-semibold">Later</button>
        <button onClick={() => update.current?.()} className="h-10 rounded-xl bg-page px-4 text-[15px] font-bold text-ink active:bg-line">
          Update
        </button>
      </div>
    </div>
  )
}
