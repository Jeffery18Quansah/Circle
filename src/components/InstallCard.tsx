import { useState } from 'react'
import { Download, Share, X } from 'lucide-react'
import { install, useInstallWay } from '../lib/install'
import { IconButton } from './ui'

const KEY = 'circle.installHidden'
const wasHidden = () => { try { return localStorage.getItem(KEY) === '1' } catch { return false } }

/** Offers to put Circle on the home screen. Once closed, it stays closed (Settings still has it). */
export function InstallCard() {
  const way = useInstallWay()
  const [hidden, setHidden] = useState(wasHidden)
  if (!way || hidden) return null

  const hide = () => {
    try { localStorage.setItem(KEY, '1') } catch { /* storage unavailable */ }
    setHidden(true)
  }

  return (
    <section aria-label="Install Circle" className="mt-3 flex items-center gap-2 rounded-[24px] bg-(--t-soft) py-3 pl-4 pr-1">
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-semibold">Put Circle on your home screen</p>
        <p className="mt-0.5 text-[14px] text-ink-soft">
          {way === 'iphone' ? <IPhoneSteps /> : 'It opens like an app, even without a connection.'}
        </p>
      </div>
      {way === 'button' && (
        <button onClick={install} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-(--t) px-4 text-[15px] font-semibold text-(--t-on)">
          <Download size={16} aria-hidden /> Install
        </button>
      )}
      <IconButton label="Not now" onClick={hide} className="shrink-0 text-ink-soft"><X size={18} /></IconButton>
    </section>
  )
}

/** iPhones have no install button, only the share menu. */
export function IPhoneSteps() {
  return <>Tap <Share size={14} className="inline align-[-2px]" aria-hidden /> Share, then “Add to Home Screen”.</>
}
