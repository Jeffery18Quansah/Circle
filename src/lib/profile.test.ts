import { beforeEach, describe, expect, it, vi } from 'vitest'

// A stand-in for Supabase: who is signed in, what their account says, and what the app sent up.
const auth = vi.hoisted(() => ({
  userId: null as string | null,
  listener: null as null | ((event: string, session: unknown) => void),
  sent: [] as { userId: string | null; name: string }[],
}))
vi.mock('./cloud', () => ({
  currentUserId: async () => auth.userId,
  supabase: {
    auth: {
      onAuthStateChange: (cb: (event: string, session: unknown) => void) => { auth.listener = cb },
      updateUser: async ({ data }: { data: { name: string } }) => { auth.sent.push({ userId: auth.userId, name: data.name }); return { error: null } },
    },
  },
}))

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
})

const flush = () => new Promise((r) => setTimeout(r, 0))
async function signIn(userId: string, name?: string) {
  auth.userId = userId
  auth.listener!('SIGNED_IN', { user: { id: userId, user_metadata: name ? { name } : {} } })
  await flush(); await flush()
}
async function signOut() {
  auth.userId = null
  auth.listener!('SIGNED_OUT', null)
  await flush()
}

describe('the organizer name', () => {
  beforeEach(() => { store.clear(); auth.sent = []; auth.userId = null; vi.resetModules() })

  it("doesn't give one person's name to the next account on the phone", async () => {
    const profile = await import('./profile')
    profile.startProfile()
    await signIn('josh')
    profile.saveMyName('Josh')
    await flush(); await flush()
    expect(auth.sent).toEqual([{ userId: 'josh', name: 'Josh' }])

    await signOut()
    await signIn('ama') // her account has no name yet
    expect(profile.myName()).toBe('')
    expect(auth.sent.filter((s) => s.userId === 'ama')).toEqual([])
  })

  it('sends a name typed while signed out to the account that signs in next', async () => {
    const profile = await import('./profile')
    profile.startProfile()
    profile.saveMyName('Kofi')
    await flush()
    await signIn('kofi')
    expect(auth.sent).toEqual([{ userId: 'kofi', name: 'Kofi' }])
    expect(profile.myName()).toBe('Kofi')
  })

  it("takes the account's own name on signing in", async () => {
    const profile = await import('./profile')
    profile.startProfile()
    await signIn('josh')
    profile.saveMyName('Josh')
    await flush(); await flush()
    await signOut()
    await signIn('esi', 'Esi')
    expect(profile.myName()).toBe('Esi')
    await signOut()
    await signIn('josh', 'Josh')
    expect(profile.myName()).toBe('Josh')
  })
})
