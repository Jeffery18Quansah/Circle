export type SmsResult =
  | { status: 'sent' }
  | { status: 'failed'; detail: string }       // this number didn't work, or we can't tell: don't try again
  | { status: 'setup_problem'; detail: string } // nothing can be sent until the account is fixed

// Problems with the account rather than the number: sender name not approved, or no credit left.
const SETUP_CODES = [402, 405]

/** Sends one text. The username "sandbox" uses Africa's Talking's simulator, where no real texts go out. */
export async function sendSms(to: string, text: string): Promise<SmsResult> {
  const username = Deno.env.get('AT_USERNAME') ?? ''
  const apiKey = Deno.env.get('AT_API_KEY') ?? ''
  const sender = Deno.env.get('AT_SENDER_ID')
  if (!username || !apiKey) return { status: 'setup_problem', detail: 'AT_USERNAME or AT_API_KEY is not set' }

  const host = username === 'sandbox' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com'
  const form = new URLSearchParams({ username, to, message: text, bulkSMSMode: '1' })
  if (sender) form.set('from', sender)

  try {
    const response = await fetch(`https://${host}/version1/messaging`, {
      method: 'POST',
      headers: { apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(15_000),
    })
    const body = await response.text()
    // 4xx: they refused the request itself (wrong key or username), so nothing went out.
    if (response.status >= 400 && response.status < 500) return { status: 'setup_problem', detail: `${response.status} ${body.slice(0, 200)}` }
    if (!response.ok) return { status: 'failed', detail: `No clear answer (${response.status})` }

    const data = JSON.parse(body)?.SMSMessageData
    const recipient = data?.Recipients?.[0]
    if (!recipient) return { status: 'setup_problem', detail: String(data?.Message ?? 'Unexpected answer') }
    const code = Number(recipient.statusCode)
    if (code >= 100 && code <= 102) return { status: 'sent' }
    return { status: SETUP_CODES.includes(code) ? 'setup_problem' : 'failed', detail: String(recipient.status ?? code) }
  } catch {
    // It may have gone out anyway. Sending twice is worse than missing one.
    return { status: 'failed', detail: 'No clear answer' }
  }
}
