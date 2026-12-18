// Proves a phone number belongs to the signed-in person, with a 6-digit code texted to it (Africa's Talking).
// A proved number shows them the groups they're in, and can receive payouts from members paying online.
//   { action: 'send', phone }        → { phone }   (the number as digits, country code first)
//   { action: 'check', phone, code } → { phone }
// Secrets: AT_USERNAME, AT_API_KEY, AT_SENDER_ID (optional).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { preflight, reply } from '../_shared/http.ts'
import { sendSms } from '../_shared/africastalking.ts'
import { internationalNumber } from '../_shared/collect.js' // built from src/lib/collect.ts

const MINUTES = 10
const TRIES = 5
// Code texts for everyone in a day. Raise it with the PHONE_CODES_PER_DAY secret as Circle grows.
const DAILY_LIMIT = Number(Deno.env.get('PHONE_CODES_PER_DAY')) || 500

async function hash(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const { data: { user } } = await db.auth.getUser(token)
  if (!user) return reply(401, { error: 'sign_in_first' })

  const body = await req.json().catch(() => ({}))
  // Numbers without a country code are taken as Ghanaian, like a GH₵ circle does.
  const phone = internationalNumber(String(body.phone ?? ''), 'GHS')
  if (!phone || !/^\d{8,15}$/.test(phone)) return reply(400, { error: 'bad_number' })
  const since = (ms: number) => new Date(Date.now() - ms).toISOString()

  if (body.action === 'send') {
    // Every code is a paid text, and accounts are free, so there are limits per account, per number and overall.
    const count = (q: PromiseLike<{ count: number | null; error: unknown }>) =>
      Promise.resolve(q).then((r) => (r.error ? Infinity : r.count ?? 0))
    const codes = () => db.from('phone_codes').select('id', { count: 'exact', head: true })
    const [hour, day, number, everyone] = await Promise.all([
      count(codes().eq('user_id', user.id).gt('created_at', since(3_600_000))),
      count(codes().eq('user_id', user.id).gt('created_at', since(86_400_000))),
      count(codes().eq('phone', phone).gt('created_at', since(86_400_000))),
      count(codes().gt('created_at', since(86_400_000))),
    ])
    if (everyone >= DAILY_LIMIT) {
      console.error('Daily limit for code texts reached')
      return reply(429, { error: 'busy' })
    }
    if (hour >= 3 || day >= 6 || number >= 5) return reply(429, { error: 'too_many' })

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
    const { error } = await db.from('phone_codes').insert({
      user_id: user.id, phone, code_hash: await hash(`${user.id}:${phone}:${code}`),
      expires_at: new Date(Date.now() + MINUTES * 60_000).toISOString(),
    })
    if (error) {
      console.error(error)
      return reply(500, { error: 'try_again' })
    }
    const sent = await sendSms(`+${phone}`, `Your Circle code is ${code}. It works for ${MINUTES} minutes. Don't share it.`)
    if (sent.status !== 'sent') {
      console.error('Code text failed', sent)
      return reply(502, { error: sent.status === 'setup_problem' ? 'sms_unavailable' : 'sms_failed' })
    }
    return reply(200, { phone })
  }

  if (body.action === 'check') {
    const code = String(body.code ?? '').replace(/\D/g, '')
    if (code.length !== 6) return reply(400, { error: 'wrong_code' })
    const { data: row, error } = await db.from('phone_codes').select('id, code_hash, attempts, expires_at')
      .eq('user_id', user.id).eq('phone', phone).is('used_at', null)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (error) return reply(500, { error: 'try_again' })
    if (!row || Date.parse(row.expires_at) < Date.now()) return reply(400, { error: 'code_expired' })
    if (row.attempts >= TRIES) return reply(429, { error: 'too_many_tries' })

    if (row.code_hash !== await hash(`${user.id}:${phone}:${code}`)) {
      await db.from('phone_codes').update({ attempts: row.attempts + 1 }).eq('id', row.id)
      return reply(400, { error: row.attempts + 1 >= TRIES ? 'too_many_tries' : 'wrong_code' })
    }
    await db.from('phone_codes').update({ used_at: new Date().toISOString() }).eq('id', row.id)
    const { error: saveError } = await db.from('verified_phones').upsert({ user_id: user.id, phone }, { ignoreDuplicates: true })
    if (saveError) {
      console.error(saveError)
      return reply(500, { error: 'try_again' })
    }
    return reply(200, { phone })
  }

  return reply(400, { error: 'unknown_action' })
})
