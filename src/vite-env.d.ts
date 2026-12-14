/// <reference types="vite/client" />

// Values come from .env.local (see .env.example). All are optional: without the RevenueCat keys purchases
// run in test mode, and without the Supabase values there is no account option.
interface ImportMetaEnv {
  readonly VITE_REVENUECAT_ANDROID_KEY?: string
  readonly VITE_REVENUECAT_IOS_KEY?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  readonly VITE_SHARE_BASE_URL?: string
}
