// Original illustrations and wax-print-inspired patterns, all hand-built SVG.
import { useId, type ReactNode } from 'react'
import { mix, themeByKey, themeVars, type PatternKind, type Theme } from '../lib/theme'

const useSvgId = () => useId().replace(/[^a-zA-Z0-9_-]/g, '')

// ---------- patterns ----------

const TILES: Record<PatternKind, { w: number; h: number; draw: (fg: string, ac: string) => ReactNode }> = {
  beads: {
    w: 36, h: 36,
    draw: (fg, ac) => (
      <>
        <circle cx={18} cy={18} r={9} fill="none" stroke={fg} strokeWidth={2.6} />
        <circle cx={18} cy={18} r={3.2} fill={ac} />
        {[[0, 0], [36, 0], [0, 36], [36, 36]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={4} fill={fg} />)}
      </>
    ),
  },
  sun: {
    w: 48, h: 48,
    draw: (fg, ac) => (
      <>
        {[9, 17, 25].map((r) => (
          <g key={r} fill="none" stroke={fg} strokeWidth={2.6}>
            <path d={`M0 ${48 - r} A${r} ${r} 0 0 1 ${r} 48`} />
            <path d={`M${48 - r} 0 A${r} ${r} 0 0 0 48 ${r}`} />
          </g>
        ))}
        <circle cx={0} cy={48} r={3.5} fill={ac} />
        <circle cx={48} cy={0} r={3.5} fill={ac} />
        <circle cx={34} cy={34} r={2.6} fill={fg} />
        <circle cx={14} cy={14} r={2.6} fill={fg} />
      </>
    ),
  },
  diamond: {
    w: 32, h: 32,
    draw: (fg, ac) => (
      <>
        <polygon points="16,3 29,16 16,29 3,16" fill="none" stroke={fg} strokeWidth={2.6} />
        <polygon points="16,11 21,16 16,21 11,16" fill={ac} />
        {[[0, 0], [32, 0], [0, 32], [32, 32]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={2.4} fill={fg} />)}
      </>
    ),
  },
  scales: {
    w: 32, h: 32,
    draw: (fg, ac) => (
      <>
        {[[0, 0], [32, 0], [16, 16], [0, 32], [32, 32]].map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r={14.5} fill="none" stroke={fg} strokeWidth={2.4} />
        ))}
        <circle cx={16} cy={4} r={2.6} fill={ac} />
        <circle cx={0} cy={20} r={2.6} fill={ac} />
        <circle cx={32} cy={20} r={2.6} fill={ac} />
      </>
    ),
  },
  zigzag: {
    w: 24, h: 20,
    draw: (fg, ac) => (
      <>
        <polyline points="0,13 6,5 12,13 18,5 24,13" fill="none" stroke={fg} strokeWidth={2.6} strokeLinejoin="round" />
        <circle cx={6} cy={16.5} r={1.8} fill={ac} />
        <circle cx={18} cy={1.5} r={1.8} fill={ac} />
      </>
    ),
  },
}

export function PatternDef({
  id, kind, fg, accent, bg, scale = 1,
}: { id: string; kind: PatternKind; fg: string; accent: string; bg?: string; scale?: number }) {
  const t = TILES[kind]
  return (
    <pattern id={id} width={t.w} height={t.h} patternUnits="userSpaceOnUse" patternTransform={`scale(${scale})`}>
      {bg && <rect width={t.w} height={t.h} fill={bg} />}
      {t.draw(fg, accent)}
    </pattern>
  )
}

/** Fills its parent with the theme's pattern, fading toward the bottom-left so text stays readable. */
export function PatternFill({ theme, fade = true, scale = 1 }: { theme: Theme; fade?: boolean; scale?: number }) {
  const id = useSvgId()
  return (
    <svg className="pointer-events-none absolute inset-0 -z-10 h-full w-full" aria-hidden>
      <defs>
        <PatternDef id={`p${id}`} kind={theme.pattern} fg={theme.deep} accent={theme.accent} scale={scale} />
        <linearGradient id={`g${id}`} x1="1" y1="0" x2="0.15" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={0.6} />
          <stop offset="0.45" stopColor="#fff" stopOpacity={0.2} />
          <stop offset="1" stopColor="#fff" stopOpacity={0.05} />
        </linearGradient>
        <mask id={`m${id}`}><rect width="100%" height="100%" fill={`url(#g${id})`} /></mask>
      </defs>
      <rect width="100%" height="100%" fill={`url(#p${id})`} mask={fade ? `url(#m${id})` : undefined} opacity={fade ? 1 : 0.45} />
    </svg>
  )
}

/** A full-bleed band in the theme colour, with pattern and a scalloped fabric edge. */
export function PatternBand({
  theme, children, className = '', edge = true,
}: { theme: Theme; children: ReactNode; className?: string; edge?: boolean }) {
  return (
    <div className={`relative isolate bg-(--t) text-(--t-on) ${className}`} style={themeVars(theme)}>
      <PatternFill theme={theme} />
      {children}
      {edge && <ScallopEdge color={theme.base} />}
    </div>
  )
}

export function ScallopEdge({ color }: { color: string }) {
  const id = useSvgId()
  return (
    <svg className="pointer-events-none absolute inset-x-0 top-full h-3.5 w-full" aria-hidden>
      <defs>
        <pattern id={`s${id}`} width={28} height={14} patternUnits="userSpaceOnUse">
          <circle cx={14} cy={0} r={14} fill={color} />
        </pattern>
      </defs>
      <rect width="100%" height="14" fill={`url(#s${id})`} />
    </svg>
  )
}

/** A small patterned tile, used for theme swatches and circle cards. */
export function Swatch({ theme, size = 44, round = true }: { theme: Theme; size?: number; round?: boolean }) {
  const id = useSvgId()
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden className="block">
      <defs>
        <PatternDef id={`w${id}`} kind={theme.pattern} fg={theme.deep} accent={theme.accent} bg={theme.base} scale={0.5} />
        <clipPath id={`c${id}`}>{round ? <circle cx={22} cy={22} r={22} /> : <rect width={44} height={44} rx={10} />}</clipPath>
      </defs>
      <rect width={44} height={44} fill={`url(#w${id})`} clipPath={`url(#c${id})`} />
    </svg>
  )
}

// ---------- objects ----------

export function Coin({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#FFC93C" stroke="#B98300" strokeWidth={r * 0.16} />
      <circle cx={x} cy={y} r={r * 0.55} fill="none" stroke="#B98300" strokeWidth={r * 0.12} />
    </g>
  )
}

/** A calabash brimming with coins: the pot everyone pays into. x/y is the bottom centre. */
export function CalabashShape({ x, y, w, coins = true }: { x: number; y: number; w: number; coins?: boolean }) {
  const id = useSvgId()
  const rx = w / 2
  const ry = w * 0.36
  const cy = y - ry
  const mouthY = cy - ry * 0.72
  return (
    <g>
      <defs>
        <clipPath id={`k${id}`}><ellipse cx={x} cy={cy} rx={rx} ry={ry} /></clipPath>
      </defs>
      {coins && (
        <>
          <Coin x={x - w * 0.14} y={mouthY - w * 0.04} r={w * 0.1} />
          <Coin x={x + w * 0.12} y={mouthY - w * 0.07} r={w * 0.1} />
          <Coin x={x} y={mouthY - w * 0.16} r={w * 0.1} />
        </>
      )}
      <ellipse cx={x} cy={cy} rx={rx} ry={ry} fill="#E08A2E" />
      <g clipPath={`url(#k${id})`}>
        <rect x={x - rx} y={cy + ry * 0.2} width={w} height={ry} fill="#C26A1A" />
        <polyline
          points={Array.from({ length: 9 }, (_, i) => `${x - rx + (i * w) / 8},${cy - ry * 0.05 + (i % 2 ? -ry * 0.16 : ry * 0.12)}`).join(' ')}
          fill="none" stroke="#6E3510" strokeWidth={w * 0.035} strokeLinejoin="round"
        />
        <line x1={x - rx} x2={x + rx} y1={cy - ry * 0.32} y2={cy - ry * 0.32} stroke="#6E3510" strokeWidth={w * 0.018} />
        <line x1={x - rx} x2={x + rx} y1={cy + ry * 0.24} y2={cy + ry * 0.24} stroke="#6E3510" strokeWidth={w * 0.018} />
      </g>
      <ellipse cx={x} cy={mouthY} rx={rx * 0.52} ry={ry * 0.17} fill="#5A2A0B" />
      {coins && <ellipse cx={x} cy={mouthY - ry * 0.02} rx={rx * 0.4} ry={ry * 0.1} fill="#FFC93C" />}
      <ellipse cx={x - rx * 0.5} cy={cy - ry * 0.18} rx={rx * 0.1} ry={ry * 0.3} fill="#fff" opacity={0.28} />
    </g>
  )
}

export function Calabash({ size = 48, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 100 80" className={className} aria-hidden>
      <CalabashShape x={50} y={78} w={96} />
    </svg>
  )
}

// ---------- people ----------

type Head = 'gele' | 'kufi' | 'puff' | 'crop' | 'wrap'
const HAIR = '#24150E'

export function Figure({
  x, y, s = 1, skin, cloth, head, raise = 0,
}: { x: number; y: number; s?: number; skin: string; cloth: Theme; head: Head; raise?: -1 | 0 | 1 }) {
  const id = useSvgId()
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <defs>
        <PatternDef id={`f${id}`} kind={cloth.pattern} fg={cloth.deep} accent={cloth.accent === '#FFFFFF' ? cloth.soft : cloth.accent} bg={cloth.base} scale={0.42} />
      </defs>
      {head === 'puff' && <circle cx={0} cy={-104} r={21} fill={HAIR} />}
      <rect x={-6.5} y={-76} width={13} height={16} fill={skin} />
      {raise !== 0 && (
        <g>
          <line x1={raise * 20} y1={-46} x2={raise * 40} y2={-84} stroke={cloth.deep} strokeWidth={13} strokeLinecap="round" />
          <circle cx={raise * 41} cy={-89} r={6.5} fill={skin} />
          <Coin x={raise * 43} y={-104} r={10} />
        </g>
      )}
      <path d="M-30,0 L-30,-36 Q-30,-64 0,-64 Q30,-64 30,-36 L30,0 Z" fill={`url(#f${id})`} />
      <path d="M-10,-63.5 L0,-50 L10,-63.5 Z" fill={skin} />
      <circle cx={0} cy={-88} r={18} fill={skin} />
      {head === 'gele' && (
        <>
          <path d="M-27,-95 C-38,-122 -12,-130 -4,-116 C2,-136 28,-132 23,-112 C35,-111 34,-95 26,-94 C10,-104 -12,-104 -27,-95 Z" fill={cloth.base} />
          <path d="M-20,-100 C-6,-108 10,-108 22,-101" fill="none" stroke={cloth.deep} strokeWidth={3} strokeLinecap="round" />
        </>
      )}
      {head === 'kufi' && (
        <>
          <path d="M-18,-94 C-18,-114 18,-114 18,-94 Z" fill={cloth.deep} />
          <circle cx={-6} cy={-102} r={2} fill={cloth.accent} /><circle cx={6} cy={-102} r={2} fill={cloth.accent} />
        </>
      )}
      {head === 'crop' && <path d="M-18.5,-89 C-19,-111 19,-111 18.5,-89 C11,-99 -11,-99 -18.5,-89 Z" fill={HAIR} />}
      {head === 'wrap' && (
        <>
          <path d="M-20,-91 C-25,-124 25,-124 20,-91 C8,-99 -8,-99 -20,-91 Z" fill={cloth.deep} />
          <circle cx={13} cy={-115} r={7} fill={cloth.base} />
        </>
      )}
    </g>
  )
}

const SKIN = ['#8D5A3B', '#5C3420', '#A86B45', '#4A2A1A', '#6B3E26']
const T = (k: string) => themeByKey(k)

/** Five members gathered around the pot. Used for the welcome screen. */
export function Gathering({ theme, className = '' }: { theme: Theme; className?: string }) {
  return (
    <svg viewBox="0 0 360 250" className={className} role="img" aria-label="Five people gathered around a calabash full of coins">
      <circle cx={180} cy={142} r={112} fill={mix('#FFFFFF', theme.base, 0.16)} />
      <ellipse cx={180} cy={236} rx={158} ry={13} fill={theme.deep} opacity={0.55} />
      <Figure x={180} y={204} s={1.02} skin={SKIN[4]} cloth={T('kola')} head="crop" />
      <Figure x={118} y={214} s={0.95} skin={SKIN[1]} cloth={T('palm')} head="kufi" raise={1} />
      <Figure x={242} y={214} s={0.95} skin={SKIN[2]} cloth={T('hibiscus')} head="puff" />
      <Figure x={56} y={232} s={0.9} skin={SKIN[0]} cloth={T('tangerine')} head="gele" />
      <Figure x={304} y={232} s={0.9} skin={SKIN[3]} cloth={T('lemon')} head="wrap" />
      <CalabashShape x={180} y={240} w={104} />
    </svg>
  )
}

/** Three heads, for the "who is in" step. */
export function Trio({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 150 110" className={className} aria-hidden>
      <Figure x={40} y={112} s={0.62} skin={SKIN[0]} cloth={T('hibiscus')} head="gele" />
      <Figure x={110} y={112} s={0.62} skin={SKIN[3]} cloth={T('palm')} head="kufi" />
      <Figure x={75} y={112} s={0.7} skin={SKIN[2]} cloth={T('tangerine')} head="puff" />
    </svg>
  )
}

/** Numbered beads on an arc, for the payout-order step. */
export function BeadPath({ theme, className = '' }: { theme: Theme; className?: string }) {
  const pts = [[18, 78], [44, 44], [80, 26], [116, 30], [140, 58]]
  return (
    <svg viewBox="0 0 160 100" className={className} aria-hidden>
      <path d="M18 78 Q40 30 80 26 T140 58" fill="none" stroke={theme.on} strokeOpacity={0.45} strokeWidth={2.5} strokeDasharray="2 6" strokeLinecap="round" />
      {pts.map(([x, y], i) => (
        <g key={i}>
          {i === 0 && <circle cx={x} cy={y} r={17} fill="none" stroke={theme.accent} strokeWidth={3.5} />}
          <circle cx={x} cy={y} r={12.5} fill={i === 0 ? theme.on : theme.deep} />
          <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontFamily="var(--font-display)" fontWeight={700} fontSize={13} fill={i === 0 ? theme.base : theme.on}>
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** Several patterned rings overlapping: many circles at once (paywall). */
export function ManyCircles({ className = '' }: { className?: string }) {
  const id = useSvgId()
  const items = [
    { t: T('palm'), x: 82 },
    { t: T('hibiscus'), x: 218 },
    { t: T('tangerine'), x: 150 },
  ]
  return (
    <svg viewBox="0 0 300 160" className={className} aria-hidden>
      <defs>
        {items.map(({ t }) => (
          <PatternDef key={t.key} id={`m${id}${t.key}`} kind={t.pattern} fg={t.deep} accent={t.accent} bg={t.base} scale={0.6} />
        ))}
      </defs>
      {items.map(({ t, x }) => (
        <g key={t.key}>
          <circle cx={x} cy={80} r={66} fill={`url(#m${id}${t.key})`} stroke="#fff" strokeWidth={5} />
          <circle cx={x} cy={80} r={40} fill={t.base} />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2 - Math.PI / 2
            return <circle key={i} cx={x + 40 * Math.cos(a)} cy={80 + 40 * Math.sin(a)} r={7} fill={i < 5 ? t.on : t.deep} stroke={t.on} strokeWidth={1.5} />
          })}
        </g>
      ))}
      <CalabashShape x={150} y={110} w={46} />
    </svg>
  )
}


