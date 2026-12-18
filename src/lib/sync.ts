import { useSyncExternalStore } from 'react'
import Dexie from 'dexie'
import { db } from './db'
import { currentUserId, supabase } from './cloud'

/**
 * Keeps this phone and the cloud copy in step, for a signed-in organizer.
 *
 * The phone's database stays what every screen reads, so the app works offline.
 * For each row, `db.synced` keeps a fingerprint of how it looked when phone and cloud last agreed:
 * - a local row whose fingerprint differs has changed on this phone, so it's sent up;
 * - a fingerprint with no local row means it was deleted here, so the cloud row is marked deleted;
 * - a cloud row that changed is saved here, unless this phone has its own unsent change (the phone wins).
 * Because it compares data rather than tracking each action, every way of changing data
 * (screens, undo, restore, the sample circle) is covered without extra code.
 */

const TABLES = ['circles', 'members', 'payments', 'payouts', 'events', 'photos'] as const
type TableName = (typeof TABLES)[number]
type Row = Record<string, unknown>

/** Phone field → cloud column, for each table. Matches supabase/migrations/0001_cloud_copy.sql, 0004 and 0005. */
const COLUMNS: Record<TableName, [field: string, column: string][]> = {
  circles: [
    ['id', 'id'], ['name', 'name'], ['amount', 'amount'], ['currency', 'currency'], ['frequency', 'frequency'],
    ['startDate', 'start_date'], ['color', 'color'], ['currentRound', 'current_round'], ['status', 'status'],
    ['sample', 'sample'], ['createdAt', 'created_at_ms'], ['feeType', 'fee_type'], ['feeValue', 'fee_value'],
    ['language', 'language'],
  ],
  members: [
    ['id', 'id'], ['circleId', 'circle_id'], ['name', 'name'], ['phone', 'phone'], ['position', 'position'],
    ['joinedRound', 'joined_round'], ['leftRound', 'left_round'], ['turns', 'turns'],
  ],
  payments: [
    ['id', 'id'], ['circleId', 'circle_id'], ['round', 'round'], ['memberId', 'member_id'], ['paidAt', 'paid_at_ms'],
    ['amount', 'amount'], ['reference', 'reference'], ['hasPhoto', 'has_photo'], ['fine', 'fine'], ['fineNote', 'fine_note'],
  ],
  payouts: [
    ['id', 'id'], ['circleId', 'circle_id'], ['round', 'round'], ['memberId', 'member_id'], ['amount', 'amount'],
    ['paidAt', 'paid_at_ms'], ['fee', 'fee'],
  ],
  events: [['id', 'id'], ['circleId', 'circle_id'], ['at', 'at_ms'], ['kind', 'kind'], ['text', 'text']],
  photos: [['id', 'id'], ['circleId', 'circle_id'], ['dataUrl', 'data_url']],
}

// Photos are about 150 KB each, so they travel a few at a time.
const BATCH: Record<TableName, number> = { circles: 500, members: 500, payments: 500, payouts: 500, events: 500, photos: 10 }

// Re-read the last minute on each pull, so a change saved on the server just as the last pull ran isn't missed.
// Rows that haven't changed are skipped, so reading them twice costs nothing.
const OVERLAP_MS = 60_000

const table = (name: TableName) => db.table<Row, string>(name)
const syncKey = (name: TableName, id: string) => `${name}:${id}`

function toCloud(name: TableName, row: Row, ownerId: string) {
  const out: Row = { owner_id: ownerId, deleted: false }
  for (const [field, column] of COLUMNS[name]) out[column] = row[field] ?? null
  return out
}

function fromCloud(name: TableName, row: Row) {
  const out: Row = {}
  for (const [field, column] of COLUMNS[name]) {
    if (row[column] !== null && row[column] !== undefined) out[field] = row[column]
  }
  return out
}

/** A short fingerprint of a row's fields, in a fixed order. Missing and null count as the same. */
function fingerprint(name: TableName, row: Row) {
  const text = JSON.stringify(COLUMNS[name].map(([field]) => row[field] ?? null))
  // cyrb53: a fast 53-bit string hash. Plenty to tell "changed" from "unchanged".
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

const chunks = <T,>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))

// ---------- where the last sync got to ----------

interface Saved {
  userId: string
  cursor: number          // newest cloud change seen, in ms
  lastSyncedAt: number
}

const SAVED_KEY = 'circle.sync'

function readSaved(): Saved | null {
  try { return JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as Saved | null } catch { return null }
}

function writeSaved(saved: Saved | null) {
  try {
    if (saved) localStorage.setItem(SAVED_KEY, JSON.stringify(saved))
    else localStorage.removeItem(SAVED_KEY)
  } catch { /* storage unavailable */ }
}

// ---------- status, for the Account screen ----------

export type SyncStatus = 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error'

export interface SyncState {
  status: SyncStatus
  lastSyncedAt: number | null
  message?: string
}

let state: SyncState = { status: 'signed-out', lastSyncedAt: readSaved()?.lastSyncedAt ?? null }
const listeners = new Set<() => void>()

function setState(next: SyncState) {
  state = next
  listeners.forEach((l) => l())
  if (next.status === 'synced') afterSync.forEach((task) => task())
}

const afterSync = new Set<() => void>()

/** Runs `task` each time a sync finishes, e.g. once circles from the cloud are on this phone. */
export function onSynced(task: () => void) {
  afterSync.add(task)
  return () => { afterSync.delete(task) }
}

export function useSyncState() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => state,
    () => state,
  )
}

// ---------- pull: cloud → phone ----------

async function pull(userId: string, since: number) {
  if (!supabase) return since
  let newest = since
  const from = new Date(Math.max(0, since - OVERLAP_MS)).toISOString()
  for (const name of TABLES) {
    for (let offset = 0; ; offset += BATCH[name]) {
      const { data, error } = await supabase
        .from(name)
        .select('*')
        .eq('owner_id', userId)
        .gt('updated_at', from)
        .order('updated_at')
        .order('id')
        .range(offset, offset + BATCH[name] - 1)
      if (error) throw new Error(error.message)
      const rows = data as Row[]
      await saveCloudRows(name, rows)
      for (const row of rows) newest = Math.max(newest, Date.parse(row.updated_at as string))
      if (rows.length < BATCH[name]) break
    }
  }
  return newest
}

async function saveCloudRows(name: TableName, rows: Row[]) {
  if (!rows.length) return
  const tables = [...new Set([name, 'synced', 'events'])]
  await db.transaction('rw', tables, async () => {
    for (const row of rows) {
      const id = row.id as string
      const key = syncKey(name, id)
      const [shadow, local] = await Promise.all([db.synced.get(key), table(name).get(id)])
      const localPrint = local ? fingerprint(name, local) : undefined
      // Changed on this phone and not sent yet: keep this phone's version; the push sends it.
      if (localPrint !== shadow?.hash) continue

      if (row.deleted) {
        if (local) await table(name).delete(id)
        if (shadow) await db.synced.delete(key)
        // History stays in the cloud for good, but a deleted circle's history leaves this phone with it.
        if (name === 'circles') await db.events.where('circleId').equals(id).delete()
        continue
      }
      const incoming = fromCloud(name, row)
      const print = fingerprint(name, incoming)
      if (print === shadow?.hash) continue // nothing new
      await table(name).put(incoming)
      await db.synced.put({ id: key, hash: print })
    }
  })
}

// ---------- push: phone → cloud ----------

async function push(userId: string) {
  if (!supabase) return
  for (const name of TABLES) {
    const [rows, shadows] = await Promise.all([
      table(name).toArray(),
      db.synced.where('id').startsWith(`${name}:`).toArray(),
    ])
    const known = new Map(shadows.map((s) => [s.id, s.hash]))
    const changed: { row: Row; key: string; hash: string }[] = []
    for (const row of rows) {
      const key = syncKey(name, row.id as string)
      const hash = fingerprint(name, row)
      if (known.get(key) !== hash) changed.push({ row, key, hash })
      known.delete(key)
    }
    const gone = [...known.keys()] // synced before, no longer on this phone

    for (const batch of chunks(changed, BATCH[name])) {
      const { error } = await supabase
        .from(name)
        .upsert(batch.map((c) => toCloud(name, c.row, userId)), {
          onConflict: 'owner_id,id',
          ignoreDuplicates: name === 'events', // history can only be added to
        })
      if (error) throw new Error(error.message)
      await db.synced.bulkPut(batch.map((c) => ({ id: c.key, hash: c.hash })))
    }

    if (!gone.length) continue
    // History is never deleted in the cloud, even when its circle is.
    if (name !== 'events') {
      for (const batch of chunks(gone, 100)) {
        const ids = batch.map((key) => key.slice(name.length + 1))
        const { error } = await supabase.from(name).update({ deleted: true }).eq('owner_id', userId).in('id', ids)
        if (error) throw new Error(error.message)
      }
    }
    await db.synced.bulkDelete(gone)
  }
}

// ---------- running it ----------

let timer: ReturnType<typeof setTimeout> | undefined
let running = false
let again = false
let current: Promise<unknown> = Promise.resolve() // the run in progress, or the last one

/** Syncs soon. Calls close together are merged into one run. */
export function requestSync(delayMs = 2000) {
  if (!supabase) return
  clearTimeout(timer)
  timer = setTimeout(run, delayMs)
}

function run() {
  if (running) {
    again = true // something changed mid-sync; go again once this run ends
    return
  }
  running = true
  current = currentUserId()
    .then(async (userId) => {
      if (!userId) return setState({ status: 'signed-out', lastSyncedAt: null })
      if (!navigator.onLine) return setState({ ...state, status: 'offline' })
      setState({ ...state, status: 'syncing', message: undefined })

      // A different account than last time: what was sent before doesn't apply to this one.
      const saved = readSaved()
      if (saved && saved.userId !== userId) await db.synced.clear()
      const since = saved?.userId === userId ? saved.cursor : 0

      const cursor = await pull(userId, since)
      await push(userId)
      const lastSyncedAt = Date.now()
      writeSaved({ userId, cursor, lastSyncedAt })
      setState({ status: 'synced', lastSyncedAt })
    })
    .catch((e: unknown) => {
      const offline = !navigator.onLine
      setState({
        ...state,
        status: offline ? 'offline' : 'error',
        message: offline ? undefined : e instanceof Error ? e.message : 'Sync failed',
      })
    })
    .finally(() => {
      running = false
      if (again) {
        again = false
        requestSync()
      }
    })
}

/** Syncs everything changed up to now and waits for it. True when phone and cloud agree. */
export async function syncNow() {
  if (running) await current // it may have read the data before the latest change
  run()
  await current
  return state.status === 'synced'
}

/** After signing out: forget what was sent, so the next account starts fresh. Circles stay on the phone. */
function forget() {
  clearTimeout(timer)
  writeSaved(null)
  db.synced.clear().finally(() => setState({ status: 'signed-out', lastSyncedAt: null }))
}

/** Call once at startup. Syncs on sign-in, after any change, when back online, and when the app is reopened. */
export function startSync() {
  if (!supabase) return
  supabase.auth.onAuthStateChange((event) => {
    // Supabase asks not to call it from inside this callback, so the work runs a moment later.
    if (event === 'SIGNED_OUT') setTimeout(forget)
    else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') requestSync(0)
  })
  Dexie.on('storagemutated', () => requestSync())
  window.addEventListener('online', () => requestSync(0))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestSync(0)
  })
}
