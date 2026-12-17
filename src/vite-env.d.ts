/// <reference types="vite/client" />

// Values come from .env.local (see .env.example). All are optional: without the Supabase values
// there are no accounts, member links or Pro payments.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  readonly VITE_SHARE_BASE_URL?: string
}
