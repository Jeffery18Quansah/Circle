import { supabase } from './cloud'

/**
 * Member links (organizer side). The database makes the token and serves the member view;
 * see supabase/migrations/0003_member_links.sql and the member page in src/view.
 */

// The member page is on the same site as the app. VITE_SHARE_BASE_URL can point links somewhere else.
const BASE_URL = (import.meta.env.VITE_SHARE_BASE_URL || window.location.origin).replace(/\/+$/, '')

/** Member links need the cloud copy. */
export const memberLinksAvailable = supabase !== null

export const memberLinkUrl = (token: string) => `${BASE_URL}/v/${token}`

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
  return memberLinkUrl(data as string)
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
}
