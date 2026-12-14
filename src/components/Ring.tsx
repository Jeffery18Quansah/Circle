import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useReducedMotion } from 'motion/react'
import { initials } from '../lib/rounds'
import { mix, type Theme } from '../lib/theme'

interface RingMember { id: string; name: string; position: number }

interface Props {
  members: RingMember[]
  paidIds: Set<string>
  recipientPosition: number
  theme: Theme
  size?: number
  labels?: boolean
  complete?: boolean
  disc?: boolean          // draw a solid medallion behind the ring (for use over a pattern)
  onBeadPress?: (memberId: string) => void
  children?: ReactNode
}

/**
 * The signature element: every member is a bead on a ring, set on the circle's colour.
 * Paid beads turn solid; the person collecting this round wears the accent halo,
 * and the ring turns to keep them at the top.
 * Tapping a bead is a shortcut for touch; the list on the screen is the accessible way to do the same.
 */
export function Ring({
  members, paidIds, recipientPosition, theme, size = 280, labels = true, complete = false, disc = true, onBeadPress, children,
}: Props) {
  const reduce = useReducedMotion()
  const n = Math.max(members.length, 1)
  const step = 360 / n
  const target = -Math.min(recipientPosition, n - 1) * step

  const [rotation, setRotation] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    if (reduce) { current.current = target; setRotation(target); return }
    const controls = animate(current.current, target, {
      type: 'spring', stiffness: 55, damping: 13,
      onUpdate: (v) => { current.current = v; setRotation(v) },
    })
    return () => controls.stop()
  }, [target, reduce])

  const c = size / 2
  const beadR = Math.min(size * 0.072, ((Math.PI * c) / n) * 0.72)
  const r = c - beadR * 1.4 - 2
  const sorted = [...members].sort((a, b) => a.position - b.position)

  const track = mix(theme.on, theme.base, 0.35)
  const emptyFill = theme.deep
  const emptyStroke = mix(theme.on, theme.base, 0.45)
  const emptyText = mix(theme.on, theme.deep, 0.8)

  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible" aria-hidden>
        {disc && <circle cx={c} cy={c} r={c} fill={theme.base} />}
        <circle cx={c} cy={c} r={r} fill="none" stroke={track} strokeWidth={Math.max(1.5, size / 150)} strokeDasharray={`${size / 120} ${size / 60}`} strokeLinecap="round" />
        {sorted.map((m) => {
          const angle = ((m.position * step + rotation - 90) * Math.PI) / 180
          const x = c + r * Math.cos(angle)
          const y = c + r * Math.sin(angle)
          const isRecipient = !complete && m.position === recipientPosition
          const paid = complete || paidIds.has(m.id)
          const rr = isRecipient ? beadR * 1.22 : beadR
          return (
            <g
              key={m.id}
              transform={`translate(${x} ${y})`}
              onClick={onBeadPress ? () => onBeadPress(m.id) : undefined}
              style={{ cursor: onBeadPress ? 'pointer' : undefined }}
            >
              {isRecipient && (
                <circle r={rr + Math.max(3, size / 55)} fill="none" stroke={theme.accent} strokeWidth={Math.max(2, size / 85)} />
              )}
              <motion.circle
                r={rr}
                initial={false}
                animate={{ fill: paid ? theme.on : emptyFill, scale: paid ? [1, 1.16, 1] : 1 }}
                transition={{ duration: reduce ? 0 : 0.35 }}
                stroke={paid ? theme.on : emptyStroke}
                strokeWidth={Math.max(1.2, size / 170)}
              />
              {labels && (
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily="var(--font-display)"
                  fontWeight={700}
                  fontSize={rr * (n > 14 ? 0.85 : 0.72)}
                  fill={paid ? theme.base : emptyText}
                  style={{ transition: 'fill .3s', pointerEvents: 'none' }}
                >
                  {n > 14 ? initials(m.name)[0] : initials(m.name)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {children && <div className="absolute inset-0 flex items-center justify-center text-center">{children}</div>}
    </div>
  )
}
