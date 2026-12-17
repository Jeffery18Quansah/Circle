/**
 * Is this really from Paystack? They sign each event's exact text with your secret key
 * (HMAC SHA-512, sent as hex in the x-paystack-signature header).
 */
export async function signedByPaystack(body: string, signature: string | null, secret: string) {
  if (!signature || !secret) return false
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(body)))
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('')
  if (expected.length !== signature.length) return false
  let diff = 0 // compare every character, so timing gives nothing away
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}
