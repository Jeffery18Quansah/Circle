import { useSyncExternalStore } from 'react'
import { createClient, type User } from '@supabase/supabase-js'

/**
 * The connection to Supabase, and signing in with an emailed code.
 * The publishable key is made to ship inside apps: the database's access rules are what keep data private.
 * Without the two values in .env.local the app runs as before, with no account option.
 */
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = url && key
  ? createClient(url, key, {
      // HashRouter uses the address bar's #, so don't look for sign-in tokens there.
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null

// ---------- who is signed in ----------

let user: User | null = null
const listeners = new Set<() => void>()

supabase?.auth.onAuthStateChange((_event, session) => {
  user = session?.user ?? null
  listeners.forEach((l) => l())
})

/** The signed-in account, or null. Updates when someone signs in or out. */
export function useAccount() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => user,
    () => null,
  )
}

export async function currentUserId() {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

// ---------- signing in ----------

/** Emails a one-time code. Creates the account the first time. */
export async function sendCode(email: string) {
  if (!supabase) throw new Error('Accounts are not set up in this version.')
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } })
  if (error?.status === 429) throw new Error('Too many codes asked for. Wait a minute and try again.')
  if (error) throw new Error("Couldn't send the code. Check the email address and your connection.")
}

export async function verifyCode(email: string, code: string) {
  if (!supabase) throw new Error('Accounts are not set up in this version.')
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
  if (error) throw new Error("That code didn't work. Check it, or send a new one.")
}

// Work that must happen while still signed in, e.g. lib/push.ts unlinking this phone from the account.
const beforeSignOut = new Set<() => Promise<void>>()

/** Runs `task` just before signing out. Failures (e.g. offline) never block signing out. */
export function onBeforeSignOut(task: () => Promise<void>) {
  beforeSignOut.add(task)
  return () => { beforeSignOut.delete(task) }
}

/**
 * Signs out on this phone only (other phones stay signed in), and works offline.
 * Circles stay on this phone; lib/sync.ts forgets what it had sent for this account.
 */
export async function signOut() {
  if (!supabase) return
  const tasks = Promise.all([...beforeSignOut].map((task) => task().catch(() => { /* offline: sign out anyway */ })))
  await Promise.race([tasks, new Promise((done) => setTimeout(done, 3000))]) // don't hang on a weak connection
  await supabase.auth.signOut({ scope: 'local' })
}
