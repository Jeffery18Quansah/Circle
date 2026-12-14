import type { CSSProperties } from 'react'

/**
 * Circle themes, drawn from wax-print fabric and market-umbrella colours.
 * Each circle picks one; it colours that circle's whole screen, its card,
 * its pattern and its ring.
 */
export type PatternKind = 'beads' | 'sun' | 'diamond' | 'scales' | 'zigzag'

export interface Theme {
  key: string
  name: string
  base: string      // the band / button colour
  deep: string      // pattern ink and pressed states
  soft: string      // tinted surfaces on white
  softDark: string  // the same tint on the dark page
  text: string      // the theme colour as readable text on the light page (4.5:1)
  textDark: string  // the same on the dark page
  on: string        // text on base
  accent: string    // the person collecting this round
  accentOn: string  // text on accent
  pattern: PatternKind
}

const INK = '#1B1530'

export const THEMES: Theme[] = [
  {
    key: 'cobalt', name: 'Cobalt', base: '#2547D0', deep: '#18308F', soft: '#E6EBFC', softDark: '#191E46',
    text: '#2547D0', textDark: '#6F86E0', on: '#FFFFFF', accent: '#FFC93C', accentOn: INK, pattern: 'beads',
  },
  {
    key: 'tangerine', name: 'Tangerine', base: '#F26A21', deep: '#B9470B', soft: '#FDE8DB', softDark: '#46251F',
    text: '#B9470B', textDark: '#F26A21', on: INK, accent: INK, accentOn: '#FFFFFF', pattern: 'sun',
  },
  {
    key: 'hibiscus', name: 'Hibiscus', base: '#CF2361', deep: '#8F1240', soft: '#FBE2EB', softDark: '#3E162E',
    text: '#CF2361', textDark: '#DC618D', on: '#FFFFFF', accent: '#FFC93C', accentOn: INK, pattern: 'diamond',
  },
  {
    key: 'palm', name: 'Palm', base: '#0C7A4C', deep: '#065332', soft: '#DFF2E7', softDark: '#132929',
    text: '#0C7A4C', textDark: '#469A77', on: '#FFFFFF', accent: '#FFC93C', accentOn: INK, pattern: 'scales',
  },
  {
    key: 'kola', name: 'Kola', base: '#7A3B1C', deep: '#4E220C', soft: '#F4E6DC', softDark: '#2B1B1E',
    text: '#7A3B1C', textDark: '#AA826E', on: '#FFFFFF', accent: '#F9A03F', accentOn: INK, pattern: 'zigzag',
  },
  {
    key: 'lemon', name: 'Lemon', base: '#FFC93C', deep: '#D99A00', soft: '#FFF4D2', softDark: '#483A25',
    text: '#8D6513', textDark: '#FFC93C', on: INK, accent: '#CF2361', accentOn: '#FFFFFF', pattern: 'sun',
  },
]

export const BRAND = THEMES[0]
export const themeByKey = (key: string) => THEMES.find((t) => t.key === key) ?? BRAND
export const getTheme = themeByKey

/** CSS variables for one theme. index.css picks the -light or -dark pair to match the phone's mode. */
export function themeVars(t: Theme): CSSProperties {
  return {
    '--t': t.base,
    '--t-deep': t.deep,
    '--t-soft-light': t.soft,
    '--t-soft-dark': t.softDark,
    '--t-text-light': t.text,
    '--t-text-dark': t.textDark,
    '--t-on': t.on,
    '--t-accent': t.accent,
    '--t-accent-on': t.accentOn,
  } as CSSProperties
}

/** Linear mix of two hex colours; amount is the share of `a`. */
export function mix(a: string, b: string, amount: number) {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ch = (p: number, s: number) => (p >> s) & 255
  const out = [16, 8, 0].map((s) => Math.round(ch(pa, s) * amount + ch(pb, s) * (1 - amount)))
  return '#' + out.map((v) => v.toString(16).padStart(2, '0')).join('')
}
