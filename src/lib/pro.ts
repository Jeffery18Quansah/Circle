import { useSyncExternalStore } from 'react'
import { Capacitor } from '@capacitor/core'
import { Purchases, PURCHASES_ERROR_CODE, type CustomerInfo, type PurchasesPackage } from '@revenuecat/purchases-capacitor'
import type { Circle } from './db'

/**
 * Pro, sold through RevenueCat (Google Play and the App Store).
 * RevenueCat is the source of truth on a phone; the result is also saved locally so Pro works offline.
 * In the browser there is no store: during development "Start Pro" just switches Pro on, for testing.
 *
 * Setup (once): in RevenueCat create an entitlement called "pro" and a current offering with
 * a monthly and an annual package, then put the public SDK keys in .env.local (see .env.example).
 */

export const FREE_CIRCLE_LIMIT = 1

/** Only running circles count toward the free limit; finished ones and the sample don't. */
export const countsTowardLimit = (c: Circle) => c.status === 'active' && !c.sample

export type Plan = 'monthly' | 'yearly'

const ENTITLEMENT = 'pro'

// RevenueCat's public SDK keys are made to ship inside the app, so a VITE_ variable is fine here.
const API_KEY = (Capacitor.getPlatform() === 'ios'
  ? import.meta.env.VITE_REVENUECAT_IOS_KEY
  : import.meta.env.VITE_REVENUECAT_ANDROID_KEY) ?? ''

/** True when real purchases can happen: on a phone, with a key set. */
export const storeAvailable = Capacitor.isNativePlatform() && API_KEY !== ''

// ---------- the saved Pro flag ----------

const KEY = 'circle.pro'
const listeners = new Set<() => void>()

const read = () => {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

/** For code outside React. Components use usePro() so they update when it changes. */
export const isPro = read

function setPro(on: boolean) {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}

export function usePro() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    read,
    () => false,
  )
}

const hasPro = (info: CustomerInfo) => ENTITLEMENT in info.entitlements.active

// ---------- RevenueCat ----------

/** Call once at startup. Connects to RevenueCat and keeps the saved flag in step with it. */
export async function initPurchases() {
  if (!storeAvailable) return
  try {
    await Purchases.configure({ apiKey: API_KEY })
    await Purchases.addCustomerInfoUpdateListener((info) => setPro(hasPro(info)))
    const { customerInfo } = await Purchases.getCustomerInfo()
    setPro(hasPro(customerInfo))
  } catch {
    // Offline or not set up yet: keep the last saved value.
  }
}

async function currentPackages() {
  const offerings = await Purchases.getOfferings()
  return { monthly: offerings.current?.monthly ?? null, yearly: offerings.current?.annual ?? null }
}

export interface Prices {
  monthly: string           // formatted by the store for the person's country
  yearly: string
  yearlySaving: number      // whole percent saved by paying yearly, 0 if none
}

/** The store's prices. Null where there is no store (the browser) or it can't be reached. */
export async function getPrices(): Promise<Prices | null> {
  if (!storeAvailable) return null
  try {
    const { monthly, yearly } = await currentPackages()
    if (!monthly || !yearly) return null
    const saving = 1 - yearly.product.price / (monthly.product.price * 12)
    return {
      monthly: monthly.product.priceString,
      yearly: yearly.product.priceString,
      yearlySaving: Math.max(0, Math.round(saving * 100)),
    }
  } catch {
    return null
  }
}

/** Buys Pro. Returns 'cancelled' if the person closed the store sheet; throws on a real error. */
export async function startPro(plan: Plan): Promise<'done' | 'cancelled'> {
  if (!storeAvailable) {
    if (!import.meta.env.DEV) throw new Error('Purchases work in the phone app.')
    setPro(true) // browser testing only
    return 'done'
  }
  const pkg: PurchasesPackage | null = (await currentPackages())[plan]
  if (!pkg) throw new Error("This plan isn't available right now.")
  try {
    const { customerInfo } = await Purchases.purchasePackage({ aPackage: pkg })
    setPro(hasPro(customerInfo))
    return 'done'
  } catch (e) {
    if ((e as { code?: string }).code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled'
    throw new Error("The purchase didn't go through. Try again.")
  }
}

/** Checks the store for an earlier purchase. Returns whether Pro is now active. */
export async function restorePro() {
  if (!storeAvailable) return read()
  const { customerInfo } = await Purchases.restorePurchases()
  const on = hasPro(customerInfo)
  setPro(on)
  return on
}
