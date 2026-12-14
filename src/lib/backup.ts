import { db, type Circle, type CircleEvent, type Member, type Payment, type PaymentPhoto, type Payout } from './db'
import { formatDay, toISODay, uid } from './circle'

/**
 * Backup files are plain JSON holding every table.
 * `version` lets a future app read older files if the data model changes.
 */
export interface Backup {
  app: 'circle'
  version: 1
  exportedAt: number
  circles: Circle[]
  members: Member[]
  payments: Payment[]
  payouts: Payout[]
  events?: CircleEvent[]  // history; missing in backups made before it existed
  photos?: PaymentPhoto[] // receipt photos
}

const LAST_BACKUP_KEY = 'circle.lastBackup'

export async function createBackup(): Promise<Backup> {
  const [circles, members, payments, payouts, events, photos] = await Promise.all([
    db.circles.toArray(), db.members.toArray(), db.payments.toArray(), db.payouts.toArray(),
    db.events.toArray(), db.photos.toArray(),
  ])
  return { app: 'circle', version: 1, exportedAt: Date.now(), circles, members, payments, payouts, events, photos }
}

export const backupFileName = () => `circle-backup-${toISODay(new Date())}.json`

export function rememberBackupSaved() {
  try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.now())) } catch { /* storage unavailable */ }
}

export function lastBackupAt() {
  try {
    const value = Number(localStorage.getItem(LAST_BACKUP_KEY))
    return value > 0 ? value : null
  } catch {
    return null
  }
}

// ---------- reading a file ----------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isString = (v: unknown) => typeof v === 'string'
const isNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

const isCircle = (v: unknown) =>
  isObject(v) && isString(v.id) && isString(v.name) && isNumber(v.amount) && isString(v.currency) &&
  ['weekly', 'biweekly', 'monthly'].includes(v.frequency as string) && isString(v.startDate) &&
  isString(v.color) && isNumber(v.currentRound) && ['active', 'complete'].includes(v.status as string) &&
  isNumber(v.createdAt)

const isMember = (v: unknown) =>
  isObject(v) && isString(v.id) && isString(v.circleId) && isString(v.name) && isNumber(v.position)

const isPayment = (v: unknown) =>
  isObject(v) && isString(v.id) && isString(v.circleId) && isNumber(v.round) && isString(v.memberId) && isNumber(v.paidAt)

const isPayout = (v: unknown) =>
  isPayment(v) && isNumber((v as Record<string, unknown>).amount)

const isEvent = (v: unknown) =>
  isObject(v) && isString(v.id) && isString(v.circleId) && isNumber(v.at) && isString(v.kind) && isString(v.text)

const isPhoto = (v: unknown) =>
  isObject(v) && isString(v.id) && isString(v.circleId) && isString(v.dataUrl) && (v.dataUrl as string).startsWith('data:image/')

const allMatch = (list: unknown, check: (v: unknown) => boolean) => Array.isArray(list) && list.every(check)
const noneOrAllMatch = (list: unknown, check: (v: unknown) => boolean) => list === undefined || allMatch(list, check)

/** Turns file text into a Backup, or throws an Error with a message that can be shown to the user. */
export function parseBackup(text: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("This file isn't a Circle backup.")
  }
  if (!isObject(data) || data.app !== 'circle') throw new Error("This file isn't a Circle backup.")
  if (data.version !== 1) throw new Error('This backup was made by a newer version of Circle. Update the app and try again.')
  const valid =
    isNumber(data.exportedAt) &&
    allMatch(data.circles, isCircle) &&
    allMatch(data.members, isMember) &&
    allMatch(data.payments, isPayment) &&
    allMatch(data.payouts, isPayout) &&
    noneOrAllMatch(data.events, isEvent) &&
    noneOrAllMatch(data.photos, isPhoto)
  if (!valid) throw new Error('This backup file is damaged, so nothing was restored.')
  return data as unknown as Backup
}

/**
 * Merges the backup into this device, all at once.
 * Circles only on this device are kept; a circle in both is replaced by the backup's copy.
 * History is combined rather than replaced, since lines are only ever added.
 */
export async function restoreBackup(backup: Backup) {
  const tables = [db.circles, db.members, db.payments, db.payouts, db.events, db.photos]
  await db.transaction('rw', tables, async () => {
    for (const c of backup.circles) {
      await db.members.where('circleId').equals(c.id).delete()
      await db.payments.where('circleId').equals(c.id).delete()
      await db.payouts.where('circleId').equals(c.id).delete()
      await db.photos.where('circleId').equals(c.id).delete()
    }
    await db.circles.bulkPut(backup.circles)
    await db.members.bulkPut(backup.members)
    await db.payments.bulkPut(backup.payments)
    await db.payouts.bulkPut(backup.payouts)
    await db.events.bulkPut(backup.events ?? [])
    await db.photos.bulkPut(backup.photos ?? [])
    const made = formatDay(new Date(backup.exportedAt))
    await db.events.bulkAdd(backup.circles.map((c) => ({
      id: uid(), circleId: c.id, at: Date.now(), kind: 'edited' as const, text: `Restored from a backup made ${made}`,
    })))
  })
}
