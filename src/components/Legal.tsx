// Links to the legal pages in public/legal/ (written by scripts/legal.mjs).
// They open in a new tab, so leaving a form half filled in loses nothing.
import type { ReactNode } from 'react'

export const LEGAL = {
  privacy: '/legal/privacy.html',
  terms: '/legal/terms.html',
  payments: '/legal/payments.html',
} as const

export function LegalLink({ page, children }: { page: keyof typeof LEGAL; children: ReactNode }) {
  return <a href={LEGAL[page]} target="_blank" rel="noopener" className="underline underline-offset-4">{children}</a>
}

/** The three pages side by side, for the foot of Settings and Help. */
export function LegalLinks() {
  return (
    <p className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[14px] text-ink-soft">
      <LegalLink page="privacy">Privacy</LegalLink>
      <LegalLink page="terms">Terms</LegalLink>
      <LegalLink page="payments">Payments and refunds</LegalLink>
    </p>
  )
}
