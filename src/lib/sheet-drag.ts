// Dragging a bottom sheet down to close it.
import { select } from './device'
import { useEffect, type RefObject } from 'react'
import { animate, type MotionValue } from 'motion/react'

const FAR = 0.3   // let go past this much of the sheet's height and it closes
const FAST = 0.4  // or on a downward flick, in px per ms

/**
 * Touch can start anywhere on the sheet: a downward pull while its content is scrolled to the top moves the sheet,
 * and anything else scrolls as usual. A mouse drags it by the handle.
 */
export function useSheetDrag(
  open: boolean, panel: RefObject<HTMLElement | null>, handle: RefObject<HTMLElement | null>, y: MotionValue, close: () => void,
) {
  useEffect(() => {
    const el = panel.current
    const grip = handle.current
    if (!open || !el || !grip) return
    let startX = 0
    let startY = 0
    let trail: { y: number; at: number }[] = [] // recent positions, to tell how fast it was going
    let state: 'idle' | 'deciding' | 'dragging' = 'idle'

    const start = (x: number, at: number, time: number) => {
      startX = x
      startY = at
      trail = [{ y: at, at: time }]
      state = 'deciding'
    }
    const follow = (at: number, time: number) => {
      trail.push({ y: at, at: time })
      y.set(Math.max(0, at - startY))
    }
    const end = (time: number, cancelled = false) => {
      const dragged = state === 'dragging'
      state = 'idle'
      if (!dragged) return
      const last = trail[trail.length - 1]
      const distance = last.y - startY
      // Speed over the final 100 ms, so holding still before letting go isn't a flick.
      const from = trail.find((p) => time - p.at <= 100) ?? last
      const flicked = (last.y - from.y) / Math.max(time - from.at, 1) > FAST
      if (!cancelled && distance > 0 && (distance > el.offsetHeight * FAR || flicked)) {
        select()
        close()
      }
      else animate(y, 0, { type: 'spring', stiffness: 420, damping: 38 })
    }

    const touchStart = (e: TouchEvent) => {
      if (e.touches.length > 1) return end(e.timeStamp, true)
      start(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp)
    }
    const touchMove = (e: TouchEvent) => {
      if (state === 'idle') return
      const t = e.touches[0]
      if (state === 'deciding') {
        const down = t.clientY - startY
        if (down === 0 && t.clientX === startX) return
        // The browser is scrolling from here on, so leave this touch alone.
        if (el.scrollTop > 0 || down <= Math.abs(t.clientX - startX)) { state = 'idle'; return }
        state = 'dragging'
      }
      e.preventDefault() // no scrolling while the sheet moves
      follow(t.clientY, e.timeStamp)
    }
    const touchEnd = (e: TouchEvent) => end(e.timeStamp)
    const touchCancel = (e: TouchEvent) => end(e.timeStamp, true)

    const pointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0) return
      grip.setPointerCapture(e.pointerId)
      start(e.clientX, e.clientY, e.timeStamp)
      state = 'dragging'
    }
    const pointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && state === 'dragging') follow(e.clientY, e.timeStamp)
    }
    const pointerUp = (e: PointerEvent) => { if (e.pointerType !== 'touch') end(e.timeStamp) }
    const pointerCancel = (e: PointerEvent) => { if (e.pointerType !== 'touch') end(e.timeStamp, true) }

    el.addEventListener('touchstart', touchStart, { passive: true })
    el.addEventListener('touchmove', touchMove, { passive: false })
    el.addEventListener('touchend', touchEnd)
    el.addEventListener('touchcancel', touchCancel)
    grip.addEventListener('pointerdown', pointerDown)
    grip.addEventListener('pointermove', pointerMove)
    grip.addEventListener('pointerup', pointerUp)
    grip.addEventListener('pointercancel', pointerCancel)
    return () => {
      el.removeEventListener('touchstart', touchStart)
      el.removeEventListener('touchmove', touchMove)
      el.removeEventListener('touchend', touchEnd)
      el.removeEventListener('touchcancel', touchCancel)
      grip.removeEventListener('pointerdown', pointerDown)
      grip.removeEventListener('pointermove', pointerMove)
      grip.removeEventListener('pointerup', pointerUp)
      grip.removeEventListener('pointercancel', pointerCancel)
    }
  }, [open, panel, handle, y, close])
}
