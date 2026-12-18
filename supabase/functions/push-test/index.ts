// "Send a test notification" on the Notifications screen: sends one to this phone straight away,
// and says what's wrong when it can't, so the organizer isn't left waiting for tomorrow's reminders.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { preflight, reply } from '../_shared/http.ts'
import { initWebPush, sendPushToSubs } from '../_shared/webpush.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const { data: { user } } = await db.auth.getUser(token)
  if (!user) return reply(401, { error: 'sign_in_first' })

  const { endpoint } = (await req.json().catch(() => null)) ?? {}
  if (typeof endpoint !== 'string' || !endpoint) return reply(400, { error: 'bad_request' })

  // Without functions_url the daily reminders and "I've paid" alerts never start (see 0009).
  const { data: runner } = await db.from('push_runner').select('functions_url').maybeSingle()
  const scheduled = Boolean(runner?.functions_url)

  if (initWebPush()) return reply(200, { result: 'keys_missing', scheduled })

  const { data: subs, error } = await db.from('push_subscriptions')
    .select('id, endpoint, p256dh, auth').eq('owner_id', user.id).eq('endpoint', endpoint)
  if (error) return reply(500, { error: 'try_again' })
  if (!subs.length) return reply(200, { result: 'not_registered', scheduled })

  const res = await sendPushToSubs(db, subs, {
    title: 'Circle',
    body: 'Notifications work on this phone.',
    url: '/#/notifications',
    tag: 'circle-test',
  })
  const code = res.codes[0]
  const result = res.sent ? 'sent'
    : code === 404 || code === 410 ? 'expired' // the phone dropped it; it's been removed
    : code === 401 || code === 403 || /VapidPkHashMismatch|mismatch/i.test(res.errors[0] ?? '') ? 'keys_mismatch' // made with other keys than the server's
    : 'failed'
  // The push service's own words, so a failure can be looked into.
  return reply(200, { result, scheduled, detail: res.errors[0] })
})
