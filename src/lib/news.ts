// "New" labels and cards that show until someone has seen the feature once. Kept on this phone.
import { useSyncExternalStore } from 'react'

export type NewsKey = 'collect-card' | 'collect-menu'

const KEY = 'circle.seen'
const listeners = new Set<() => void>()

function read(): string[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] }
}
let seen = read()

export const useSeen = (key: NewsKey) => useSyncExternalStore(
  (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
  () => seen.includes(key),
  () => true,
)

export function markSeen(...keys: NewsKey[]) {
  if (keys.every((k) => seen.includes(k))) return
  seen = [...new Set([...seen, ...keys])]
  try { localStorage.setItem(KEY, JSON.stringify(seen)) } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}
