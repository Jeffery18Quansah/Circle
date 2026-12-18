import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Bell, BellOff, LoaderCircle, Smartphone, TriangleAlert } from 'lucide-react'
import { useAccount } from '../lib/cloud'
import {
  DEFAULT_PUSH_PREFS, disablePush, enablePush, loadPushState, needsHomeScreenForPush,
  pushConfigured, pushSupported, savePushPreferences, sendTestPush, type PushPrefs, type PushState, type PushTestResult,
} from '../lib/push'
import { BRAND } from '../lib/theme'
import { goBack } from '../lib/nav'
import { success, tap, warn } from '../lib/device'
import { PatternBand } from '../components/Art'
import { IPhoneSteps } from '../components/InstallPrompt'
import { Button, IconButton, PageTitle } from '../components/ui'

export default function Notifications() {
  const navigate = useNavigate()
  const account = useAccount()
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [testNote, setTestNote] = useState<{ ok: boolean; text: string } | null>(null)

  const sendTest = async () => {
    setTesting(true)
    setTestNote(null)
    try {
      const { result, scheduled, detail } = await sendTestPush()
      const ok = result === 'sent'
      if (ok) success()
      else warn()
      setTestNote({ ok, text: TEST_RESULT[result] + (ok && !scheduled ? ' ' + NOT_SCHEDULED : '') + (!ok && detail ? ` (${detail})` : '') })
    } catch (e) {
      warn()
      setTestNote({ ok: false, text: e instanceof Error ? e.message : TEST_RESULT.failed })
    } finally {
      setTesting(false)
    }
  }

  useEffect(() => {
    loadPushState().then(setState).catch(() => setState({ permission: 'default', subscribed: false, prefs: DEFAULT_PUSH_PREFS }))
  }, [account?.id])

  const toggleEnabled = async () => {
    if (!state) return
    setBusy(true)
    setError(null)
    try {
      const next = state.subscribed ? await disablePush() : await enablePush()
      setState(next)
      if (next.subscribed) success()
      else tap()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update notifications.")
    } finally {
      setBusy(false)
    }
  }

  const togglePref = async (key: keyof PushPrefs) => {
    if (!state) return
    const on = !state.prefs[key]
    const show = (value: boolean) => setState((s) => s && { ...s, prefs: { ...s.prefs, [key]: value } })
    show(on)
    setError(null)
    tap()
    try {
      await savePushPreferences({ [key]: on })
    } catch (e) {
      show(!on)
      setError(e instanceof Error ? e.message : "Couldn't save that.")
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-8">
          <header className="flex h-12 items-center">
            <IconButton label="Back" onClick={() => goBack(navigate, '/settings')} className="-ml-2">
              <ArrowLeft size={22} />
            </IconButton>
          </header>
          <div className="mt-3">
            <PageTitle
              title="Notifications"
              subtitle="Get alerts even when Circle is closed."
            />
          </div>
        </div>
      </PatternBand>

      <div className="pb-safe space-y-4 px-5 pt-8">
        {!pushConfigured ? (
          <p className="rounded-[24px] bg-surface p-5 text-[16px] text-ink-soft">
            Push notifications aren’t set up in this version of the app.
          </p>
        ) : needsHomeScreenForPush ? (
          <section className="rounded-[24px] bg-surface p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-page text-(--t-text)">
                <Smartphone size={20} />
              </span>
              <div>
                <h2 className="font-display text-[19px] font-semibold">Add Circle to your home screen first</h2>
                <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">
                  On iPhone, notifications only work after Circle is on your home screen. <IPhoneSteps />
                </p>
              </div>
            </div>
          </section>
        ) : !pushSupported ? (
          <p className="rounded-[24px] bg-surface p-5 text-[16px] text-ink-soft">
            This browser doesn’t support background notifications.
          </p>
        ) : !account ? (
          <section className="rounded-[24px] bg-surface p-5">
            <h2 className="font-display text-[19px] font-semibold">Sign in first</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">
              Background notifications run from your cloud copy so they can reach you when the app is closed.
            </p>
            <Link to="/account?next=notifications" className="mt-4 block">
              <Button className="w-full">Sign in</Button>
            </Link>
          </section>
        ) : state && (
          <>
            <section className="rounded-[24px] bg-surface p-5">
              <div className="flex items-center gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-page text-(--t-text)">
                  {state.subscribed ? <Bell size={22} /> : <BellOff size={22} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[19px] font-semibold">
                    {state.subscribed ? 'Notifications are on' : 'Notifications are off'}
                  </p>
                  <p className="text-[14px] text-ink-soft">
                    {state.subscribed ? 'This device will get alerts in the background.' : 'Turn on to get reminders and payment alerts.'}
                  </p>
                </div>
              </div>

              {state.permission === 'denied' && (
                <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-page p-3.5 text-[14px] text-late">
                  <TriangleAlert size={18} className="mt-0.5 shrink-0" />
                  <span>Notifications are blocked for Circle. Allow them in your browser or phone settings, then come back here.</span>
                </div>
              )}

              <Button
                variant={state.subscribed ? 'secondary' : 'primary'}
                className="mt-5 w-full"
                disabled={busy || state.permission === 'denied'}
                onClick={toggleEnabled}
              >
                {busy && <LoaderCircle size={18} className="animate-spin" />}
                {state.subscribed ? 'Turn off on this device' : 'Turn on notifications'}
              </Button>
            </section>

            {state.subscribed && (
              <section className="overflow-hidden rounded-[24px] bg-surface">
                <ToggleRow
                  title="Collection reminders"
                  detail="Day before, day of, and when a round is overdue"
                  checked={state.prefs.reminders}
                  onChange={() => togglePref('reminders')}
                />
                <ToggleRow
                  title="Member payments"
                  detail="When someone pays online or taps “I’ve paid” on a member link"
                  checked={state.prefs.reports}
                  onChange={() => togglePref('reports')}
                />
                <ToggleRow
                  title="Payout ready"
                  detail="When everyone has paid for the current round"
                  checked={state.prefs.payouts}
                  onChange={() => togglePref('payouts')}
                  last
                />
              </section>
            )}

            {state.subscribed && (
              <section className="rounded-[24px] bg-surface p-5">
                <p className="text-[15px] leading-relaxed text-ink-soft">
                  Reminders and payout alerts come once a day, around 8 in the morning. Payments and “I’ve paid” reports come straight away, and so does word that your own payment in someone’s circle went through.
                </p>
                <Button variant="secondary" className="mt-4 w-full" disabled={testing} onClick={sendTest}>
                  {testing && <LoaderCircle size={18} className="animate-spin" />}
                  Send a test notification
                </Button>
                {testNote && (
                  <p role="status" className={`mt-3 text-[15px] font-medium ${testNote.ok ? 'text-ink' : 'text-late'}`}>{testNote.text}</p>
                )}
              </section>
            )}

            {error && (
              <p className="rounded-2xl bg-surface px-4 py-3 text-[14px] font-medium text-late">{error}</p>
            )}
          </>
        )}
      </div>
    </div>
  )
}

const RESUBSCRIBE = 'Tap “Turn off on this device”, then turn notifications on again.'
const TEST_RESULT: Record<PushTestResult, string> = {
  sent: 'Sent. It should show up in a few seconds. If it doesn’t, allow notifications for Circle in your phone’s settings.',
  not_registered: 'This phone isn’t linked to your account. ' + RESUBSCRIBE,
  expired: 'This phone’s link has expired. ' + RESUBSCRIBE,
  keys_mismatch: 'This phone was set up with old notification keys. ' + RESUBSCRIBE,
  keys_missing: 'Notifications aren’t set up on the server yet.',
  failed: 'Couldn’t send it. Try again in a moment.',
}
const NOT_SCHEDULED = 'But daily reminders and “I’ve paid” alerts aren’t switched on on the server yet.'

function ToggleRow({ title, detail, checked, onChange, last = false }: {
  title: string
  detail: string
  checked: boolean
  onChange: () => void
  last?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className={`flex w-full items-center gap-4 px-5 py-4 text-left active:bg-line ${last ? '' : 'border-b-2 border-page'}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium text-ink">{title}</span>
        <span className="block text-[14px] text-ink-soft">{detail}</span>
      </span>
      <span
        aria-hidden
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-(--t)' : 'bg-line'}`}
      >
        <span
          className={`absolute top-0.5 size-6 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-5.5' : 'translate-x-0.5'}`}
        />
      </span>
    </button>
  )
}
