import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { ChevronsLeft, type LucideIcon } from 'lucide-react'
import { select, tap } from '../lib/device'

const ACTION_WIDTH = 74
const spring = { type: 'spring', stiffness: 500, damping: 42 } as const

export interface SwipeAction { label: string; icon: LucideIcon; onClick: () => void; main?: boolean }

interface SwipeRowProps {
  actions: SwipeAction[]
  name: string             // whose row it is, for screen readers
  className?: string       // the card itself; needs a solid background to cover the actions
  peek?: boolean           // nudge open once, to show that it swipes
  children: ReactNode
}

/**
 * A card that slides left to show quick actions. They're shortcuts: each is also reachable without swiping.
 * One row is open at a time; a tap anywhere else closes it.
 */
export function SwipeRow({ actions, name, className = '', peek = false, children }: SwipeRowProps) {
  const box = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const visibility = useTransform(x, (v) => (v < 0 ? 'visible' : 'hidden')) // also keeps closed actions out of tab order
  const open = useRef(false)
  const dragged = useRef(false)
  const width = actions.length * ACTION_WIDTH

  const settle = (to: boolean) => {
    if (to && !open.current) select()
    open.current = to
    animate(x, to ? -width : 0, spring)
    if (to) markSwipeLearned()
  }

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!open.current || box.current?.contains(e.target as Node)) return
      open.current = false
      animate(x, 0, spring)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [x])

  const inView = useInView(box, { once: true, amount: 1 })
  const still = useReducedMotion()
  useEffect(() => {
    if (!peek || !inView || still || peeked) return
    let nudge: { stop: () => void } | undefined
    const timer = setTimeout(() => {
      if (x.get() !== 0) return
      peeked = true
      nudge = animate(x, [0, -ACTION_WIDTH, -ACTION_WIDTH, 0], { duration: 1.5, times: [0, 0.3, 0.65, 1], ease: 'easeInOut' })
    }, 900)
    return () => {
      clearTimeout(timer)
      if (nudge && !open.current && !dragged.current) { nudge.stop(); x.set(0) }
    }
  }, [peek, inView, still, x])

  return (
    <div ref={box} className="relative overflow-hidden">
      <motion.div className="absolute inset-y-0 right-0 flex" style={{ visibility }} role="group" aria-label={`Quick actions for ${name}`}>
        {actions.map(({ label, icon: Icon, onClick, main }) => (
          <button
            key={label}
            onClick={() => { tap(); settle(false); onClick() }}
            style={{ width: ACTION_WIDTH }}
            className={`flex flex-col items-center justify-center gap-1 text-[13px] font-semibold ${
              main ? 'bg-(--t) text-(--t-on) active:bg-(--t-deep) active:text-white' : 'bg-line text-ink active:bg-surface'
            }`}
          >
            <Icon size={20} aria-hidden /> {label}
          </button>
        ))}
      </motion.div>
      <motion.div
        className={`relative ${className}`}
        style={{ x }}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -width, right: 0 }}
        dragElastic={{ left: 0.12, right: 0 }}
        dragMomentum={false}
        onDragStart={() => { dragged.current = true }}
        onDragEnd={(_, info) => {
          const fast = Math.abs(info.velocity.x) > 300
          settle(fast ? info.velocity.x < 0 : x.get() < -width / 2)
          setTimeout(() => { dragged.current = false }) // after the click that ends a mouse drag
        }}
        onClickCapture={(e) => {
          if (!box.current?.contains(e.target as Node) || (!open.current && !dragged.current)) return
          // A tap on an open row only closes it.
          e.preventDefault()
          e.stopPropagation()
          if (!dragged.current) settle(false)
        }}
      >
        {children}
      </motion.div>
    </div>
  )
}

// ---------- telling people about it ----------

let peeked = false // once each time the app is opened
const KEY = 'circle.swipeLearned'
const listeners = new Set<() => void>()
let learned = (() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })()

function markSwipeLearned() {
  if (learned) return
  learned = true
  try { localStorage.setItem(KEY, '1') } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}

/** True until they've swiped a card open once, or said they've got it. */
export const useSwipeHint = () =>
  useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => !learned)

/** One line saying that cards swipe. Shows nothing once they know. */
export function SwipeHint({ what, className = '' }: { what: string; className?: string }) {
  if (!useSwipeHint()) return null
  return (
    <div className={`flex items-center gap-2 text-[14px] text-ink-soft ${className}`}>
      <ChevronsLeft size={18} className="shrink-0 text-(--t-text)" aria-hidden />
      <p className="flex-1">Swipe {what} left for quick actions.</p>
      <button onClick={markSwipeLearned} className="h-10 shrink-0 rounded-full px-3 font-semibold text-ink active:bg-surface">Got it</button>
    </div>
  )
}
