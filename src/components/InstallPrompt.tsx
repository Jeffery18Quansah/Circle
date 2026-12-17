import { useEffect, useState } from 'react'
import { Download, EllipsisVertical, Share, SquarePlus } from 'lucide-react'
import { install, isMobile, useInstallWay } from '../lib/install'
import { Button, Sheet } from './ui'

const DISMISSED_KEY = 'circle.installPromptDismissed'
const wasDismissed = () => { try { return sessionStorage.getItem(DISMISSED_KEY) === '1' } catch { return false } }

/**
 * Prompts phone browser visitors to add Circle to their home screen when they open the app.
 * Dismissing hides it for this browser session; it won't show once installed. Desktop uses Settings instead.
 */
export function InstallPrompt() {
  const way = useInstallWay()
  const [ready, setReady] = useState(false)
  const [dismissed, setDismissed] = useState(wasDismissed)

  // Brief pause so the page renders first and beforeinstallprompt has a moment to arrive.
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 600)
    return () => clearTimeout(timer)
  }, [])

  const dismiss = () => {
    try { sessionStorage.setItem(DISMISSED_KEY, '1') } catch { /* storage unavailable */ }
    setDismissed(true)
  }

  const handleInstall = async () => {
    await install()
    dismiss()
  }

  const open = isMobile && ready && Boolean(way) && !dismissed

  return (
    <Sheet open={open} onClose={dismiss} label="Add Circle to your home screen">
      <div className="flex items-center gap-3.5">
        <img src="/circle-app-icon.svg" alt="" className="size-13 shrink-0 rounded-2xl shadow-sm" />
        <div className="min-w-0">
          <h2 className="font-display text-[22px] font-bold leading-tight">Add Circle to your home screen</h2>
          <p className="mt-1 text-[15px] text-ink-soft">Open it like an app, even without a connection.</p>
        </div>
      </div>

      {way === 'button' && (
        <div className="mt-6 flex flex-col gap-2">
          <Button className="w-full" onClick={handleInstall}>
            <Download size={18} aria-hidden /> Add to home screen
          </Button>
          <Button variant="ghost" className="w-full" onClick={dismiss}>
            Not now
          </Button>
        </div>
      )}

      {way === 'iphone' && (
        <>
          <ol className="mt-5 space-y-3 rounded-2xl bg-surface p-4 text-[15px] text-ink">
            <li className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-page text-[13px] font-bold text-(--t-text)">1</span>
              <span>
                Tap <Share size={15} className="mx-0.5 inline align-[-2px] text-(--t-text)" aria-hidden /> <strong>Share</strong> in your browser bar
              </span>
            </li>
            <li className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-page text-[13px] font-bold text-(--t-text)">2</span>
              <span>
                Tap <SquarePlus size={15} className="mx-0.5 inline align-[-2px] text-(--t-text)" aria-hidden /> <strong>Add to Home Screen</strong>
              </span>
            </li>
          </ol>
          <div className="mt-5">
            <Button variant="secondary" className="w-full" onClick={dismiss}>
              Not now
            </Button>
          </div>
        </>
      )}

      {way === 'android' && (
        <>
          <ol className="mt-5 space-y-3 rounded-2xl bg-surface p-4 text-[15px] text-ink">
            <li className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-page text-[13px] font-bold text-(--t-text)">1</span>
              <span>
                Tap <EllipsisVertical size={15} className="inline align-[-2px] text-(--t-text)" aria-hidden /> <strong>Menu</strong> in your browser
              </span>
            </li>
            <li className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-page text-[13px] font-bold text-(--t-text)">2</span>
              <span>
                Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>
              </span>
            </li>
          </ol>
          <div className="mt-5">
            <Button variant="secondary" className="w-full" onClick={dismiss}>
              Not now
            </Button>
          </div>
        </>
      )}
    </Sheet>
  )
}

/** iPhones have no install button, only the share menu. */
export function IPhoneSteps() {
  return <>Tap <Share size={14} className="inline align-[-2px]" aria-hidden /> Share, then “Add to Home Screen”.</>
}

/** Fallback instructions for Android browsers that don't expose beforeinstallprompt. */
export function AndroidSteps() {
  return <>Open <EllipsisVertical size={14} className="inline align-[-2px]" aria-hidden /> Menu, then “Add to Home screen”.</>
}
