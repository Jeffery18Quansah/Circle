import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AnimatePresence, motion, useMotionValue } from 'motion/react'
import { Check } from 'lucide-react'
import { pushBackHandler, tap } from '../lib/device'
import { useSheetDrag } from '../lib/sheet-drag'

// Buttons and inputs read the active theme from CSS variables (--t, --t-on …),
// so they take on whichever circle's colours they sit inside.
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent'

const variants: Record<Variant, string> = {
  primary: 'bg-(--t) text-(--t-on) active:bg-(--t-deep) active:text-white',
  secondary: 'bg-surface text-ink active:bg-line',
  ghost: 'text-ink-soft active:bg-surface',
  danger: 'bg-late text-white active:brightness-90',
  accent: 'bg-(--t-accent) text-(--t-accent-on) active:brightness-95',
}

export function Button({
  variant = 'primary', className = '', children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...rest}
      className={`inline-flex h-13 items-center justify-center gap-2 rounded-full px-6 text-[16px] font-semibold transition-[transform,background-color,opacity] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-40 ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

/** The action on an unpaid row. Outlined so it reads as a button, not as a "Paid" status badge. */
export function MarkPaidButton({ name, round, onClick }: { name: string; round: number; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label={`Mark ${name} paid for round ${round + 1}`}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-2 border-ink/15 bg-page px-3.5 text-[14px] font-semibold text-ink transition active:bg-line"
    >
      <Check size={15} strokeWidth={2.75} aria-hidden /> Mark paid
    </button>
  )
}

export function IconButton({ label, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      {...rest}
      className={`grid size-11 place-items-center rounded-full transition active:bg-current/10 ${className}`}
    >
      {children}
    </button>
  )
}

interface SheetProps { open: boolean; onClose: () => void; label?: string; children: ReactNode }

/** A panel that slides up from the bottom. Closes on Escape, back, a tap outside, or a drag down. */
export function Sheet({ open, onClose, label, children }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })
  const handle = useRef<HTMLDivElement>(null)
  const y = useMotionValue<number | string>(0)
  useSheetDrag(open, panel, handle, y, useCallback(() => closeRef.current(), []))

  // While open: Escape and Android back close it, and keyboard focus moves into it,
  // then returns to whatever opened it.
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const close = () => closeRef.current()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    const removeBack = pushBackHandler(close)
    return () => {
      window.removeEventListener('keydown', onKey)
      removeBack()
      opener?.focus({ preventScroll: true }) // don't jump the page back to the button
    }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <motion.div
            className="absolute inset-0 bg-black/50"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            className="pb-safe relative max-h-[88dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[28px] bg-page px-6 text-ink focus:outline-none"
            style={{ y }}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
          >
            <div ref={handle} className="-mx-6 cursor-grab pb-5 pt-3 active:cursor-grabbing" aria-hidden>
              <div className="mx-auto h-1.5 w-10 rounded-full bg-line" />
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

/**
 * Shows one short message for a few seconds, optionally with an Undo action.
 * Spread `toast.props` onto <Toast>. A new message replaces the old one, so only the latest action can be undone.
 */
export function useToast() {
  const [current, setCurrent] = useState<{ message: string; undo?: () => Promise<unknown> } | null>(null)

  useEffect(() => {
    if (!current) return
    const timer = setTimeout(() => setCurrent(null), current.undo ? 6000 : 3000)
    return () => clearTimeout(timer)
  }, [current])

  const undo = () => {
    if (!current?.undo) return
    setCurrent(null)
    tap()
    current.undo()
  }

  return {
    show: (message: string, undo?: () => Promise<unknown>) => setCurrent({ message, undo }),
    clear: () => setCurrent(null),
    props: {
      message: current?.message ?? null,
      actionLabel: current?.undo ? 'Undo' : undefined,
      onAction: undo,
    },
  }
}

interface ToastProps {
  message: string | null      // null hides the toast
  actionLabel?: string
  onAction?: () => void
  offset?: number             // extra px above the safe area, to clear a bottom bar
}

/** A short message at the bottom of the screen, with an optional action such as Undo. */
export function Toast({ message, actionLabel, onAction, offset = 0 }: ToastProps) {
  return (
    // The live region stays in the page so screen readers announce each new message.
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-30 mx-auto max-w-md px-5"
      style={{ bottom: `calc(max(env(safe-area-inset-bottom), 16px) + ${offset}px)` }}
    >
      <AnimatePresence>
        {message && (
          <motion.div
            key={message}
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
            className="pointer-events-auto flex min-h-13 items-center gap-3 rounded-2xl bg-ink py-1.5 pl-4 pr-1.5 text-page shadow-[0_12px_28px_-10px_rgba(0,0,0,.5)]"
          >
            <span className="flex-1 text-[15px] font-medium">{message}</span>
            {actionLabel && (
              <button onClick={onAction} className="h-10 rounded-xl bg-page px-4 text-[15px] font-bold text-ink active:bg-line">
                {actionLabel}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-[15px] font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="mt-2 block text-[14px] text-ink-soft">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'h-13 w-full rounded-2xl bg-surface px-4 text-[17px] text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-(--t)'

// Letter shapes from public/circle-horizontal-*.svg.
const LETTERS = [
  'M 215,55 C 177,33 133,30 94,48 C 52,67 25,108 25,153 C 25,218 78,270 146,270 C 189,270 225,248 251,212 Q 255,207 249,202 L 212,175 Q 205,170 200,176 C 186,193 169,203 147,203 C 117,203 92,181 92,151 C 92,121 116,97 147,97 Q 158,97 167,101 C 168,75 189,55 215,55 Z',
  'M 270,99 H 314 Q 322,99 322,107 V 256 Q 322,264 314,264 H 270 Q 262,264 262,256 V 107 Q 262,99 270,99 Z',
  'M 345,96 H 387 Q 396,96 396,104 V 120 C 408,98 427,89 451,98 Q 458,100 457,107 L 448,149 Q 447,157 440,155 C 414,148 397,159 397,181 V 256 Q 397,264 389,264 H 345 Q 337,264 337,256 V 104 Q 337,96 345,96 Z',
  'M 620,122 Q 627,128 619,134 L 586,162 Q 581,166 575,162 C 565,154 556,150 545,150 C 526,150 511,163 511,182 C 511,200 526,213 545,213 C 556,213 567,207 578,197 Q 583,192 590,197 L 620,219 Q 627,224 622,231 C 603,255 576,270 540,270 C 490,270 450,231 450,182 C 450,132 490,92 545,92 C 575,92 601,104 620,122 Z',
  'M 642,35 H 687 Q 696,35 696,43 V 256 Q 696,264 688,264 H 642 Q 633,264 633,256 V 43 Q 633,35 642,35 Z',
  'M 806,90 C 860,90 900,129 900,185 V 188 Q 900,196 891,196 H 773 C 777,210 791,220 807,220 C 820,220 832,214 843,205 Q 849,200 855,204 L 887,221 Q 893,225 889,232 C 869,256 840,270 805,270 C 750,270 709,231 709,180 C 709,129 750,90 806,90 Z M 773,162 H 838 C 833,147 821,138 806,138 C 791,138 779,147 773,162 Z',
]

/**
 * The Circle logo: a ring of beads plus the wordmark, with the gold bead as the accent.
 * On a coloured band it takes the text colour; `onLight` gives blue beads and ink letters for white pages.
 */
export function Logo({ height = 28, onLight = false }: { height?: number; onLight?: boolean }) {
  const beads = onLight ? 'var(--t)' : 'currentColor'
  const letters = onLight ? 'var(--color-ink)' : 'currentColor'
  return (
    <svg viewBox="0 0 412 112" height={height} width={(height * 412) / 112} role="img" aria-label="Circle">
      <g fill={beads}>
        <circle cx="56" cy="20" r="15.3" />
        <circle cx="87.177" cy="74" r="15.3" />
        <circle cx="56" cy="92" r="15.3" />
        <circle cx="24.823" cy="74" r="15.3" />
        <circle cx="24.823" cy="38" r="15.3" />
      </g>
      <circle cx="88.476" cy="37.25" r="16.4" fill="var(--t-accent)" />
      <g transform="translate(132 18) scale(0.313)">
        <g transform="translate(-25 -27)" fill={letters} fillRule="evenodd">
          {LETTERS.map((d) => <path key={d.slice(0, 12)} d={d} />)}
          <circle cx="292.5" cy="58.5" r="30.5" />
          <circle cx="213.5" cy="100" r="34.5" fill="var(--t-accent)" />
        </g>
      </g>
    </svg>
  )
}

/** Thin page header used on the tab screens and settings-style pages. */
export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h1 className="font-display text-[32px] font-bold leading-[1.05] tracking-tight">{title}</h1>
      {subtitle && <p className="mt-1.5 text-[16px] opacity-85">{subtitle}</p>}
    </div>
  )
}
