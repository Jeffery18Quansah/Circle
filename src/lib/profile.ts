// The organizer's own name: greets them on Home and signs their SMS reminders.
// Kept on this phone, and with the account when signed in so it comes back on a new one.
import { useSyncExternalStore } from 'react'
import { currentUserId, supabase } from './cloud'

export const NAME_MAX = 30
const KEY = 'circle.myName'
// unsent: the account doesn't have this one yet. owner: the account it was set or seen on; none if set while signed out.
interface Saved { name: string; unsent?: boolean; owner?: string }

const listeners = new Set<() => void>()
let saved: Saved = (() => {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null) ?? { name: '' } } catch { return { name: '' } }
})()

function save(next: Saved) {
  saved = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}

export const myName = () => saved.name

/** Their name, or '' until they tell us. */
export const useMyName = () =>
  useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, myName)

/** True when this name may go to that account: it's theirs, or was set while nobody was signed in. */
const belongsTo = (userId: string) => !saved.owner || saved.owner === userId

async function send() {
  const userId = await currentUserId()
  if (!supabase || !userId || !belongsTo(userId)) return
  const { name } = saved
  save({ name, unsent: true, owner: userId })
  const { error } = await supabase.auth.updateUser({ data: { name } })
  if (!error && saved.name === name && saved.owner === userId) save({ name, owner: userId })
}

export function saveMyName(name: string) {
  save({ name: name.trim() })
  currentUserId().then((userId) => { if (userId) save({ ...saved, owner: userId }) }).catch(() => {})
  send().catch(() => { /* goes up next time the app opens */ })
}

/** Call once at startup. On signing in, the account's name wins unless this phone has a newer one to send. */
export function startProfile() {
  supabase?.auth.onAuthStateChange((event, session) => {
    // Whoever signs in next may be someone else, so don't send them this name.
    if (event === 'SIGNED_OUT' && saved.unsent) save({ name: saved.name, owner: saved.owner })
    if (!session || (event !== 'SIGNED_IN' && event !== 'INITIAL_SESSION')) return
    const userId = session.user.id
    const theirs: unknown = session.user.user_metadata?.name
    if (!belongsTo(userId)) {
      save({ name: typeof theirs === 'string' ? theirs : '', owner: userId }) // someone else's name: don't greet or sign as them
    } else if (typeof theirs === 'string' && theirs && !saved.unsent) {
      if (theirs !== saved.name || saved.owner !== userId) save({ name: theirs, owner: userId })
    } else if (saved.name) {
      setTimeout(() => { send().catch(() => {}) }) // Supabase asks not to call it from inside this callback
    }
  })
}
