// Phone numbers, as people type them and as WhatsApp and SMS need them.

/** Country calling codes for currencies used in one country. Shared currencies (XOF, EUR) need a + number. */
const DIAL_CODE: Record<string, string> = {
  GHS: '233', NGN: '234', KES: '254', ZAR: '27', USD: '1', GBP: '44', INR: '91',
}

/** Trims a typed phone number; empty becomes undefined so it isn't stored. */
export const cleanPhone = (phone?: string) => phone?.trim() || undefined

/**
 * The full number as digits: country code first, no + or spaces.
 * "024 123 4567" in a GHS circle becomes "233241234567". Returns null when it can't tell the country.
 */
export function internationalNumber(phone: string | undefined, currency: string) {
  if (!phone) return null
  const trimmed = phone.trim()
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 7) return null
  if (trimmed.startsWith('+')) return digits
  if (digits.startsWith('00')) return digits.slice(2)
  const local = digits.replace(/^0/, '')
  // Local numbers in these countries are at most 10 digits without the 0; longer ones already have a country code.
  if (local.length > 10) return local
  const code = DIAL_CODE[currency]
  return code ? code + local : null
}
