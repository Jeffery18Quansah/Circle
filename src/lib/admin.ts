import { supabase } from './cloud'

/**
 * The admin back office (#/admin). Who is an admin is decided by the server
 * (supabase/migrations/0013_admin.sql): every call here fails for anyone else.
 */

export interface AdminSettings {
  collectEnabled: boolean
  circlePercent: number
  paystackPercent: number
  capMinor: number | null
  proMonthlyMinor: number
  proYearlyMinor: number
  smsEnabled: boolean
  smsMonthlyLimit: number
  smsCostMinor: number | null // estimated price of one text; null when not set
}

export interface AdminTotals {
  payments: number; paidInMinor: number; circleMinor: number; organizerMinor: number
  proPayments: number; proMinor: number; signups: number; circles: number
  textsSent: number; textsFailed: number
}

export interface AdminPayment {
  reference: string; email: string | null; circleName: string | null; round: number
  amountMinor: number; circleMinor: number; totalMinor: number
  status: 'started' | 'abandoned' | 'paid' | 'recorded'; createdAt: string; paidAt: string | null
}

export interface AdminOverview {
  now: string
  settings: AdminSettings
  totals: { month: AdminTotals; all: AdminTotals }
  activeCircles: number
  attention: {
    unfinished: AdminPayment[]
    unrecorded: AdminPayment[]
    unconfirmedAccounts: { email: string | null; kind: 'momo' | 'bank'; bankName: string; accountName: string; updatedAt: string; pending: boolean }[]
    failedTexts: number
    proUnfinished: number
  }
  recent: {
    payments: AdminPayment[]
    pro: { email: string | null; plan: 'monthly' | 'yearly'; amountMinor: number; status: 'started' | 'paid'; createdAt: string; paidAt: string | null }[]
    signups: { email: string | null; createdAt: string; circles: number; pro: boolean }[]
  }
  sms: { topSenders: { email: string | null; sent: number }[] }
}

const NOT_ADMIN = "This page is for Circle's team."

function explain(message: string | undefined): Error {
  if (message?.includes('not_admin')) return new Error(NOT_ADMIN)
  if (message?.includes('bad_setting')) return new Error('One of the settings was refused. Check the values and try again.')
  return new Error("Couldn't reach Circle. Check your connection and try again.")
}

/** Whether to show the Admin row in Settings. The server checks again on every call. */
export async function checkAdmin(): Promise<boolean> {
  if (!supabase) return false
  const { data, error } = await supabase.rpc('is_admin')
  return !error && data === true
}

export async function loadOverview(): Promise<AdminOverview> {
  if (!supabase) throw new Error(NOT_ADMIN)
  const { data, error } = await supabase.rpc('admin_overview')
  if (error) throw explain(error.message)
  return data as AdminOverview
}

export async function saveSettings(changes: Partial<AdminSettings>): Promise<AdminSettings> {
  if (!supabase) throw new Error(NOT_ADMIN)
  const { data, error } = await supabase.rpc('admin_save_settings', { p: changes })
  if (error) throw explain(error.message)
  return data as AdminSettings
}

// ---------- showing and editing ----------

export function money(minor: number, currency = 'GHS'): string {
  const symbol = currency === 'GHS' ? 'GH₵' : `${currency} `
  return symbol + (minor / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export type SettingsForm = {
  collectEnabled: boolean; circlePercent: string; proMonthlyMinor: string; proYearlyMinor: string
  smsEnabled: boolean; smsMonthlyLimit: string; smsCostMinor: string
}

const cedis = (minor: number) => (minor / 100).toFixed(2)

export function settingsToForm(s: AdminSettings): SettingsForm {
  return {
    collectEnabled: s.collectEnabled,
    circlePercent: String(s.circlePercent),
    proMonthlyMinor: cedis(s.proMonthlyMinor),
    proYearlyMinor: cedis(s.proYearlyMinor),
    smsEnabled: s.smsEnabled,
    smsMonthlyLimit: String(s.smsMonthlyLimit),
    // Up to 4 decimals of a cedi, at least 2: 2.5 pesewas → "0.025".
    smsCostMinor: s.smsCostMinor === null ? '' : (s.smsCostMinor / 100).toFixed(4).replace(/(\.\d\d\d*?)0+$/, '$1'),
  }
}

const NUMBER = /^\d+(\.\d+)?$/

/**
 * Cedis typed in a box → pesewas, or null when it has more decimals than allowed.
 * `fraction` is how many decimals of a pesewa may be kept (2 for an SMS price: GH₵0.0255 → 2.55).
 */
function toMinor(text: string, fraction = 0): number | null {
  const t = text.trim()
  if (!NUMBER.test(t)) return null
  const scale = 10 ** fraction
  const exact = Number(t) * 100 * scale
  const kept = Math.round(exact)
  return Math.abs(kept - exact) < 1e-6 ? kept / scale : null
}

/** The settings that changed, checked the way the server checks them, or what's wrong. */
export function parseSettingsForm(
  form: SettingsForm, current: AdminSettings,
): { changes: Partial<AdminSettings> } | { error: string } {
  const next: Partial<AdminSettings> = {}

  next.collectEnabled = form.collectEnabled
  next.smsEnabled = form.smsEnabled

  const percent = form.circlePercent.trim()
  if (!NUMBER.test(percent) || Number(percent) >= 20) return { error: "Circle's share must be a number from 0 to under 20%." }
  next.circlePercent = Number(percent)

  for (const key of ['proMonthlyMinor', 'proYearlyMinor'] as const) {
    const minor = toMinor(form[key])
    if (minor === null || minor <= 0) return { error: 'Pro prices must be more than GH₵0, to the pesewa.' }
    next[key] = minor
  }

  const limit = form.smsMonthlyLimit.trim()
  if (!/^\d+$/.test(limit)) return { error: 'The SMS limit must be a whole number, 0 or more.' }
  next.smsMonthlyLimit = Number(limit)

  if (form.smsCostMinor.trim() === '') next.smsCostMinor = null
  else {
    const minor = toMinor(form.smsCostMinor, 2)
    if (minor === null) return { error: 'The SMS price must be in cedis, at most 4 decimals (for example 0.025).' }
    next.smsCostMinor = minor
  }

  const changes: Partial<AdminSettings> = {}
  for (const key of Object.keys(next) as (keyof AdminSettings)[]) {
    if (next[key] !== current[key]) (changes as Record<string, unknown>)[key] = next[key]
  }
  return { changes }
}
