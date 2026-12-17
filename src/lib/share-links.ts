import { useEffect, useSyncExternalStore } from 'react'
import { supabase, useAccount } from './cloud'
import { syncNow } from './sync'

/**
 * Member links (organizer side). The database makes the token and serves the member view;
 * see supabase/migrations/0003_member_links.sql and the member page in src/view.
 */

// The member page is on the same site as the app. VITE_SHARE_BASE_URL can point links somewhere else.
const BASE_URL = (import.meta.env.VITE_SHARE_BASE_URL || window.location.origin).replace(/\/+$/, '')

/** Member links need the cloud copy. */
export const memberLinksAvailable = supabase !== null

export const memberLinkUrl = (token: string) => `${BASE_URL}/v/${token}`

// ---------- the link that goes into shared messages ----------

// By circle: the link, or null when the organizer turned it off. A circle that isn't here hasn't had one.
// Kept on the phone so messages shared offline still carry it.
type Links = Record<string, string | null>
const KEY = 'circle.memberLinks'
const listeners = new Set<() => void>()
let owner: string | null = null
let links: Links = {}
let checking: Promise<void> | null = null
let checkedAt = 0

function remember(circleId: string, link: string | null) {
  links = { ...links, [circleId]: link }
  saveLinks()
}
function saveLinks() {
  try { localStorage.setItem(KEY, JSON.stringify({ owner, links })) } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}

function switchTo(userId: string) {
  if (owner === userId) return
  owner = userId
  links = {}
  checking = null
  checkedAt = 0
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { owner: string; links: Links } | null
    if (saved?.owner === userId) links = saved.links
  } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}

/** Reads this organizer's links, at most once a minute. */
function checkLinks() {
  if (checking || Date.now() - checkedAt < 60_000) return checking ?? Promise.resolve()
  const asked = owner
  const check = (async () => {
    const { data, error } = await supabase!.from('share_links').select('circle_id, token, revoked_at')
    if (error) throw new Error(error.message)
    if (owner !== asked) return // someone else signed in meanwhile
    const next: Links = {}
    for (const r of data) if (r.revoked_at === null || !next[r.circle_id]) next[r.circle_id] = r.revoked_at === null ? memberLinkUrl(r.token) : null
    links = next
    checkedAt = Date.now()
    saveLinks()
  })().finally(() => { if (checking === check) checking = null })
  checking = check
  return check
}

const making = new Set<string>()

async function ensureLink(circleId: string) {
  const asked = owner
  await checkLinks()
  if (owner !== asked || circleId in links || making.has(circleId)) return
  making.add(circleId)
  try {
    if (!(await syncNow())) return // the circle has to be online for the link to show anything
    // A plain insert fails if another phone just made one, instead of replacing it.
    const { data, error } = await supabase!.from('share_links').insert({ circle_id: circleId }).select('token').single()
    if (owner !== asked) return
    if (data) return remember(circleId, memberLinkUrl(data.token as string))
    if (error?.code !== '23505') return
    checkedAt = 0
    await checkLinks()
  } finally {
    making.delete(circleId)
  }
}

/**
 * The link to put in this circle's messages, made the first time it's needed.
 * Pass null for a circle that isn't loaded yet, or one whose messages don't carry a link.
 * Null when the organizer turned it off or the app has no accounts; undefined signed out, or when it isn't ready yet.
 */
export function useMemberLink(circleId: string | null) {
  const userId = useAccount()?.id
  useEffect(() => {
    if (!userId || !supabase || !circleId) return
    switchTo(userId)
    ensureLink(circleId).catch(() => { /* offline: the saved link stands */ })
  }, [userId, circleId])
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => (!supabase || !circleId ? null : userId && owner === userId ? links[circleId] : undefined),
  )
}

/** Adds the member link, when there is one, to a message. */
export const withMemberLink = (text: string, link: string | null | undefined) => (link ? `${text}\n\nSee who has paid: ${link}` : text)

/** What to tell the organizer when a message had to go without the link, or null when there's nothing to say. */
export const missingLinkNote = (link: string | null | undefined, signedIn: boolean) =>
  link !== undefined ? null : signedIn ? "Sent without the member link. It isn't ready yet." : 'Sign in to add a link members can open'

// ---------- managing it, on the Member link sheet ----------

/** The circle's working link, or null if it has none. */
export async function getMemberLink(circleId: string) {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('share_links')
    .select('token')
    .eq('circle_id', circleId)
    .is('revoked_at', null)
    .maybeSingle()
  if (error) throw new Error("Couldn't check the member link. Check your connection.")
  return data ? memberLinkUrl(data.token as string) : null
}

/** Makes a new link, turning off any older one. */
export async function createMemberLink(circleId: string) {
  if (!supabase) throw new Error('Accounts are not set up in this version.')
  const { data, error } = await supabase.rpc('create_share_link', { p_circle_id: circleId })
  if (error?.message.includes('circle_not_synced')) {
    throw new Error("This circle isn't saved online yet. Stay online for a moment, then try again.")
  }
  if (error) throw new Error("Couldn't make the link. Check your connection.")
  const link = memberLinkUrl(data as string)
  remember(circleId, link)
  return link
}

/** Stops the circle's link working. */
export async function turnOffMemberLink(circleId: string) {
  if (!supabase) return
  const { error } = await supabase
    .from('share_links')
    .update({ revoked_at: new Date().toISOString() })
    .eq('circle_id', circleId)
    .is('revoked_at', null)
  if (error) throw new Error("Couldn't turn the link off. Check your connection.")
  remember(circleId, null)
}
