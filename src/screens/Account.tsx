import { useState } from 'react'
import { LegalLink } from '../components/Legal'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CloudCheck, CloudOff, LoaderCircle, Mail, RefreshCw, TriangleAlert } from 'lucide-react'
import { sendCode, signOut, supabase, useAccount, verifyCode } from '../lib/cloud'
import { requestSync, useSyncState, type SyncState } from '../lib/sync'
import { BRAND } from '../lib/theme'
import { goBack } from '../lib/nav'
import { success, warn } from '../lib/device'
import { PatternBand } from '../components/Art'
import { Button, Field, IconButton, PageTitle, Sheet, inputClass } from '../components/ui'

export default function Account() {
  const navigate = useNavigate()
  const account = useAccount()

  return (
    <div className="flex min-h-dvh flex-col">
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-8">
          <header className="flex h-12 items-center">
            <IconButton label="Back" onClick={() => goBack(navigate, '/settings')} className="-ml-2"><ArrowLeft size={22} /></IconButton>
          </header>
          <div className="mt-3">
            <PageTitle
              title="Account"
              subtitle={account ? 'Your circles are saved online too.' : 'Sign in to keep a copy of your circles online.'}
            />
          </div>
        </div>
      </PatternBand>

      <div className="pb-safe space-y-4 px-5 pt-8">
        {!supabase ? (
          <p className="rounded-[24px] bg-surface p-5 text-[16px] text-ink-soft">Accounts aren't set up in this version of the app.</p>
        ) : account ? (
          <SignedIn email={account.email ?? ''} />
        ) : (
          <SignIn />
        )}
      </div>
    </div>
  )
}

// ---------- signed out ----------

function SignIn() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim())
  const codeOk = /^\d{6,10}$/.test(code.trim())

  const send = () => {
    if (!emailOk) return
    setBusy(true)
    setError(null)
    sendCode(email)
      .then(() => { setCodeSent(true); setCode('') })
      .catch((e: Error) => { warn(); setError(e.message) })
      .finally(() => setBusy(false))
  }

  const verify = () => {
    if (!codeOk) return
    setBusy(true)
    setError(null)
    verifyCode(email, code)
      .then(() => {
        success()
        if (params.get('next') === 'pro') navigate('/pro', { replace: true }) // they came from the Pro screen
        else if (params.get('next') === 'notifications') navigate('/notifications', { replace: true })
        else if (params.get('next') === 'groups') navigate('/groups', { replace: true })
      })
      .catch((e: Error) => { warn(); setError(e.message) })
      .finally(() => setBusy(false))
  }

  return (
    <>
      <section className="rounded-[24px] bg-surface p-5">
        {!codeSent ? (
          <form onSubmit={(e) => { e.preventDefault(); send() }}>
            <Field label="Email">
              <input
                className={`${inputClass} !bg-page`}
                type="email" inputMode="email" autoComplete="email" autoFocus
                value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
              />
            </Field>
            <Button type="submit" className="mt-4 w-full" disabled={busy || !emailOk}>
              <Mail size={18} /> Email me a code
            </Button>
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); verify() }}>
            <Field label="Code" hint={`Sent to ${email.trim()}. It can take a minute; check spam too.`}>
              <input
                className={`${inputClass} tnum !bg-page font-display !text-[22px] font-semibold tracking-[0.3em]`}
                inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={10}
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456"
              />
            </Field>
            <Button type="submit" className="mt-4 w-full" disabled={busy || !codeOk}>Sign in</Button>
            <div className="mt-2 flex gap-2">
              <Button type="button" variant="ghost" className="flex-1" disabled={busy} onClick={send}>Send again</Button>
              <Button type="button" variant="ghost" className="flex-1" onClick={() => { setCodeSent(false); setError(null) }}>
                Change email
              </Button>
            </div>
          </form>
        )}
      </section>

      {error && <p role="alert" className="rounded-2xl bg-late-soft p-4 text-[15px] font-medium text-late">{error}</p>}

      <p className="px-1 text-[14px] text-ink-soft">
        Optional. Without an account everything stays on this phone, as now. With one, your circles come back
        on a new phone after you sign in. By signing in you agree to the <LegalLink page="terms">terms</LegalLink> and
        the <LegalLink page="privacy">privacy policy</LegalLink>.
      </p>
    </>
  )
}

// ---------- signed in ----------

function SignedIn({ email }: { email: string }) {
  const sync = useSyncState()
  const [confirmOut, setConfirmOut] = useState(false)

  return (
    <>
      <section className="rounded-[24px] bg-surface p-5">
        <p className="text-[14px] text-ink-soft">Signed in as</p>
        <p className="truncate text-[17px] font-semibold">{email}</p>

        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-page p-3" role="status" aria-live="polite">
          <StatusIcon status={sync.status} />
          <span className="min-w-0 flex-1 text-[15px]">{statusText(sync)}</span>
        </div>

        <Button
          variant="secondary"
          className="mt-4 w-full !bg-page"
          disabled={sync.status === 'syncing'}
          onClick={() => requestSync(0)}
        >
          <RefreshCw size={18} /> Sync now
        </Button>
      </section>

      <Button variant="ghost" className="w-full" onClick={() => setConfirmOut(true)}>Sign out</Button>

      <Sheet open={confirmOut} onClose={() => setConfirmOut(false)} label="Sign out">
        <h2 className="font-display text-[24px] font-bold">Sign out?</h2>
        <p className="mt-1.5 text-[16px] text-ink-soft">
          Your circles stay on this phone. Changes made while signed out won't be saved online until you sign in again.
        </p>
        <div className="mt-6 flex flex-col gap-2 pb-2">
          <Button variant="danger" onClick={() => { setConfirmOut(false); signOut() }}>Sign out</Button>
          <Button variant="ghost" onClick={() => setConfirmOut(false)}>Stay signed in</Button>
        </div>
      </Sheet>
    </>
  )
}

function StatusIcon({ status }: { status: SyncState['status'] }) {
  if (status === 'syncing') return <LoaderCircle size={20} className="shrink-0 animate-spin text-(--t-text)" aria-hidden />
  if (status === 'offline') return <CloudOff size={20} className="shrink-0 text-ink-soft" aria-hidden />
  if (status === 'error') return <TriangleAlert size={20} className="shrink-0 text-late" aria-hidden />
  return <CloudCheck size={20} className="shrink-0 text-(--t-text)" aria-hidden />
}

function statusText({ status, lastSyncedAt, message }: SyncState) {
  if (status === 'syncing') return 'Syncing…'
  if (status === 'offline') return "Offline. Changes will sync when you're back online."
  if (status === 'error') return `Couldn't sync: ${message ?? 'unknown problem'}. It will try again.`
  if (!lastSyncedAt) return 'Waiting to sync…'
  return `Up to date · ${syncedWhen(lastSyncedAt)}`
}

const syncedWhen = (at: number) => {
  const d = new Date(at)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? `today ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
