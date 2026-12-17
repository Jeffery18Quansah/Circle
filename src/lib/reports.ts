// Payments members say they've made, from the member page. They wait here until the organizer answers.
// Kept on the server only (supabase/migrations/0005_member_reports.sql): nothing is recorded until it's confirmed.
import { useSyncExternalStore } from 'react'
import type { Circle, Member } from './db'
import { currentUserId, supabase } from './cloud'
import { acceptReport } from './circle'

export interface PaymentReport {
  id: string
  circleId: string
  memberId: string
  round: number
  amount: number
  reference?: string
}

let waiting: PaymentReport[] = []
const listeners = new Set<() => void>()

function set(next: PaymentReport[]) {
  waiting = next
  listeners.forEach((l) => l())
}

/** Every report still waiting, oldest first, across all circles. */
export const useReports = () => useSyncExternalStore(
  (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
  () => waiting,
  () => waiting,
)

export async function refreshReports() {
  if (!supabase || !(await currentUserId())) return
  const { data, error } = await supabase
    .from('payment_reports')
    .select('id, circle_id, member_id, round, amount, reference')
    .eq('status', 'pending')
    .order('created_at')
  if (error) return // offline: keep what we had
  set(data.map((r) => ({
    id: r.id, circleId: r.circle_id, memberId: r.member_id, round: r.round, amount: Number(r.amount), reference: r.reference ?? undefined,
  })))
}

/** Call once at startup. Looks for reports on sign-in, when the app is reopened, and every minute while it's open. */
export function startReports() {
  if (!supabase) return
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') set([])
    else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') setTimeout(refreshReports)
  })
  const ifVisible = () => { if (document.visibilityState === 'visible') refreshReports() }
  document.addEventListener('visibilitychange', ifVisible)
  setInterval(ifVisible, 60_000)
}

/** Answers a report on the server. False when it was already answered, e.g. on another phone. */
async function answer(report: PaymentReport, status: 'confirmed' | 'dismissed') {
  const { data, error } = await supabase!
    .from('payment_reports').update({ status }).eq('id', report.id).eq('status', 'pending').select('id')
  if (error) throw new Error("Couldn't save that. Check your connection.")
  set(waiting.filter((r) => r.id !== report.id))
  return data.length > 0
}

/** Records the payment. The server is told first, so two phones can't both record it. */
export async function confirmReport(circle: Circle, member: Member, report: PaymentReport) {
  if (await answer(report, 'confirmed')) await acceptReport(circle, report.round, member, report.amount, report.reference)
}

export const dismissReport = (report: PaymentReport) => answer(report, 'dismissed')
