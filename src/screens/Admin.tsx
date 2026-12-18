import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, List as ListIcon, LoaderCircle, RefreshCw, SlidersHorizontal, TriangleAlert, Wallet, type LucideIcon,
} from 'lucide-react'
import { useAccount } from '../lib/cloud'
import {
  loadOverview, money, parseSettingsForm, saveSettings, settingsToForm,
  type AdminOverview, type AdminPayment, type SettingsForm,
} from '../lib/admin'
import { BRAND } from '../lib/theme'
import { goBack } from '../lib/nav'
import { select, success, tap, warn } from '../lib/device'
import { PatternBand } from '../components/Art'
import { Button, IconButton, PageTitle } from '../components/ui'

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export default function Admin() {
  const navigate = useNavigate()
  const account = useAccount()
  const [data, setData] = useState<AdminOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // The tab lives in the address (#/admin?tab=settings), so a refresh or Back keeps it.
  const [params, setParams] = useSearchParams()
  const tab: AdminTab = TABS.some((t) => t.key === params.get('tab')) ? (params.get('tab') as AdminTab) : 'money'
  const setTab = (t: AdminTab) => setParams(t === 'money' ? {} : { tab: t }, { replace: true })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await loadOverview())
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load.")
    } finally {
      setLoading(false)
    }
  }, [])

  // Only when the person changes, not on every token refresh. Never show one account's data to the next.
  const accountId = account?.id
  useEffect(() => {
    setData(null)
    if (accountId) load()
    else setLoading(false)
  }, [accountId, load])

  return (
    <div className="flex min-h-dvh flex-col">
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-8">
          <header className="flex h-12 items-center justify-between">
            <IconButton label="Back" onClick={() => goBack(navigate, '/settings')} className="-ml-2">
              <ArrowLeft size={22} />
            </IconButton>
            {data && (
              <IconButton label="Refresh" onClick={() => { tap(); load() }} className="-mr-2" disabled={loading}>
                <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
              </IconButton>
            )}
          </header>
          <div className="mt-3">
            <PageTitle title="Admin" subtitle={data ? TABS.find((t) => t.key === tab)!.title : "Circle's money, payments and texts."} />
          </div>
        </div>
      </PatternBand>

      <div className={`space-y-4 px-5 pt-8 ${data ? 'pb-tabbar' : 'pb-safe pb-10'}`}>
        {!account ? (
          <Card title="Sign in first">
            <Link to="/account" className="mt-3 block"><Button className="w-full">Sign in</Button></Link>
          </Card>
        ) : !data && loading ? (
          <p className="flex items-center gap-2 text-ink-soft"><LoaderCircle size={18} className="animate-spin" /> Loading…</p>
        ) : !data ? (
          <Card title="Couldn't open the back office">
            <p className="mt-1.5 text-[15px] text-ink-soft">{error}</p>
            {error !== "This page is for Circle's team." && (
              <Button variant="secondary" className="mt-4 w-full" onClick={load}>Try again</Button>
            )}
          </Card>
        ) : (
          <>
            {error && <p className="rounded-2xl bg-surface p-4 text-[14px] text-late">{error}</p>}
            {/* All tabs stay mounted, so switching never loses what was typed in Settings. */}
            <div hidden={tab !== 'money'} className="space-y-4"><Totals data={data} /><Texts data={data} /></div>
            <div hidden={tab !== 'attention'} className="space-y-4"><Attention data={data} /></div>
            <div hidden={tab !== 'latest'} className="space-y-4"><Recent data={data} /></div>
            <div hidden={tab !== 'settings'} className="space-y-4">
              <Settings data={data} onSaved={(settings) => setData((d) => d && { ...d, settings })} />
            </div>
            <p className="text-center text-[13px] text-ink-faint">As of {when(data.now)}</p>
          </>
        )}
      </div>
      {data && <AdminTabs tab={tab} onChange={setTab} problems={problemCount(data)} />}
    </div>
  )
}

type AdminTab = 'money' | 'attention' | 'latest' | 'settings'
const TABS: { key: AdminTab; label: string; icon: LucideIcon; title: string }[] = [
  { key: 'money', label: 'Money', icon: Wallet, title: "What Circle earned, and texts sent." },
  { key: 'attention', label: 'Attention', icon: TriangleAlert, title: 'Payments and accounts to look at.' },
  { key: 'latest', label: 'Latest', icon: ListIcon, title: 'Recent payments, Pro and sign-ups.' },
  { key: 'settings', label: 'Settings', icon: SlidersHorizontal, title: 'Rates, prices and switches.' },
]

const problemCount = (d: AdminOverview) =>
  d.attention.unrecorded.length + d.attention.unconfirmedAccounts.length + d.attention.failedTexts

/** The back office's own tab bar, styled like the app's (components/TabBar.tsx). */
function AdminTabs({ tab, onChange, problems }: { tab: AdminTab; onChange: (t: AdminTab) => void; problems: number }) {
  return (
    <nav
      aria-label="Admin"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-line bg-page/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="grid h-16 grid-cols-4">
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key
          return (
            <li key={key}>
              <button
                aria-current={active ? 'page' : undefined}
                onClick={() => { select(); onChange(key); window.scrollTo({ top: 0 }) }}
                className={`flex h-full w-full flex-col items-center justify-center gap-1 text-[12px] font-semibold transition-colors ${
                  active ? 'text-(--t-text)' : 'text-ink-faint'
                }`}
              >
                <span className="relative">
                  <Icon size={23} strokeWidth={active ? 2.5 : 2} aria-hidden />
                  {key === 'attention' && problems > 0 && (
                    <span className="tnum absolute -right-3 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-late px-1 text-[11px] font-bold text-white">
                      {problems > 99 ? '99+' : problems}
                      <span className="sr-only"> to look at</span>
                    </span>
                  )}
                </span>
                {label}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[24px] bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[19px] font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Tabs<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex rounded-full bg-page p-1 text-[13px] font-semibold">
      {options.map(([key, label]) => (
        <button
          key={key} role="tab" aria-selected={value === key}
          onClick={() => { tap(); onChange(key) }}
          className={`rounded-full px-3 py-1.5 transition ${value === key ? 'bg-(--t) text-(--t-on)' : 'text-ink-soft'}`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-page p-3.5">
      <p className="text-[13px] text-ink-soft">{label}</p>
      <p className="mt-0.5 font-display text-[21px] font-semibold tabular-nums">{value}</p>
      {note && <p className="text-[12px] text-ink-soft">{note}</p>}
    </div>
  )
}

function Totals({ data }: { data: AdminOverview }) {
  const [period, setPeriod] = useState<'month' | 'all'>('month')
  const t = data.totals[period]
  const cost = data.settings.smsCostMinor
  const earned = t.circleMinor + t.proMinor
  return (
    <Card title="Totals" aside={<Tabs value={period} onChange={setPeriod} options={[['month', 'This month'], ['all', 'All time']]} />}>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="col-span-2">
          <Stat label="Circle earned (about)" value={money(earned)}
            note={`${money(t.circleMinor)} from online payments, ${money(t.proMinor)} from Pro`} />
        </div>
        <Stat label="Online payments" value={t.payments} note={`${money(t.paidInMinor)} paid in`} />
        <Stat label="To organizers" value={money(t.organizerMinor)} />
        <Stat label="Pro passes sold" value={t.proPayments} />
        <Stat label="Sign-ups" value={t.signups} />
        <Stat label="New circles" value={t.circles} note={`${data.activeCircles} running now`} />
        <Stat label="Texts sent" value={t.textsSent}
          note={cost === null ? 'Set a price per text below' : `About ${money(t.textsSent * cost)}`} />
      </div>
      <p className="mt-3 text-[13px] text-ink-soft">
        Circle's share is worked out on each payment. Paystack's fee is paid from the same fees, so what Circle keeps can differ by a few pesewas.
      </p>
    </Card>
  )
}

function PaymentRow({ p, showWhen = 'created' }: { p: AdminPayment; showWhen?: 'created' | 'paid' }) {
  return (
    <li className="border-b-2 border-surface py-2.5 last:border-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[15px] font-medium">{p.circleName ?? 'Deleted circle'} · round {p.round + 1}</span>
        <span className="shrink-0 tabular-nums text-[15px] font-semibold">{money(p.totalMinor)}</span>
      </div>
      <div className="flex items-baseline justify-between gap-3 text-[13px] text-ink-soft">
        <span className="min-w-0 truncate">{p.email ?? 'Deleted account'}</span>
        <span className="shrink-0">
          {STATUS[p.status]} · {when(showWhen === 'paid' && p.paidAt ? p.paidAt : p.createdAt)}
        </span>
      </div>
      <p className="select-all text-[12px] text-ink-faint">{p.reference}</p>
    </li>
  )
}

const STATUS: Record<AdminPayment['status'], string> = {
  started: 'Not finished', abandoned: 'Replaced', paid: 'Paid, not recorded', recorded: 'Recorded',
}

function List({ empty, children }: { empty: string; children: ReactNode[] }) {
  return children.length === 0
    ? <p className="mt-2 text-[14px] text-ink-soft">{empty}</p>
    : <ul className="mt-2 max-h-[420px] overflow-y-auto rounded-2xl bg-page px-3.5">{children}</ul>
}

function Attention({ data }: { data: AdminOverview }) {
  const a = data.attention
  const problems = a.unrecorded.length + a.unconfirmedAccounts.length + a.failedTexts
  return (
    <Card title="Needs attention" aside={problems > 0 && <TriangleAlert size={20} className="text-late" aria-label="Problems" />}>
      <h3 className="mt-4 text-[15px] font-semibold">Paid over a day ago, not in the organizer's books</h3>
      <p className="text-[13px] text-ink-soft">The organizer's phone hasn't opened Circle since, or recording failed.</p>
      <List empty="None.">{a.unrecorded.map((p) => <PaymentRow key={p.reference} p={p} showWhen="paid" />)}</List>

      <h3 className="mt-5 text-[15px] font-semibold">Payout accounts not confirmed</h3>
      <List empty="None.">
        {a.unconfirmedAccounts.map((x, i) => (
          <li key={i} className="border-b-2 border-surface py-2.5 text-[14px] last:border-0">
            <p className="font-medium">{x.email ?? 'Deleted account'}</p>
            <p className="text-[13px] text-ink-soft">
              {x.kind === 'momo' ? 'Mobile money' : 'Bank'} · {x.bankName} · {x.accountName}
              {x.pending ? ' · a change is waiting' : ''} · {day(x.updatedAt)}
            </p>
          </li>
        ))}
      </List>

      <h3 className="mt-5 text-[15px] font-semibold">Checkouts not finished (last 7 days)</h3>
      <p className="text-[13px] text-ink-soft">Members who opened Paystack over an hour ago and didn't pay. Usually they changed their mind.</p>
      <List empty="None.">{a.unfinished.map((p) => <PaymentRow key={p.reference} p={p} />)}</List>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <Stat label="Texts failed this month" value={a.failedTexts} />
        <Stat label="Pro checkouts not finished" value={a.proUnfinished} note="Last 7 days" />
      </div>
    </Card>
  )
}

function Recent({ data }: { data: AdminOverview }) {
  const [tab, setTab] = useState<'payments' | 'pro' | 'signups'>('payments')
  const r = data.recent
  return (
    <Card title="Latest" aside={<Tabs value={tab} onChange={setTab} options={[['payments', 'Online'], ['pro', 'Pro'], ['signups', 'Sign-ups']]} />}>
      {tab === 'payments' && (
        <List empty="No online payments yet.">{r.payments.map((p) => <PaymentRow key={p.reference} p={p} />)}</List>
      )}
      {tab === 'pro' && (
        <List empty="No Pro payments yet.">
          {r.pro.map((p, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 border-b-2 border-surface py-2.5 last:border-0">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium">{p.email ?? 'Deleted account'}</span>
                <span className="block text-[13px] text-ink-soft">
                  {p.plan === 'yearly' ? 'Year' : 'Month'} · {p.status === 'paid' ? 'Paid' : 'Not finished'} · {when(p.paidAt ?? p.createdAt)}
                </span>
              </span>
              <span className="shrink-0 tabular-nums font-semibold">{money(p.amountMinor)}</span>
            </li>
          ))}
        </List>
      )}
      {tab === 'signups' && (
        <List empty="No sign-ups yet.">
          {r.signups.map((u, i) => (
            <li key={i} className="border-b-2 border-surface py-2.5 last:border-0">
              <p className="truncate text-[15px] font-medium">{u.email ?? 'No email'}</p>
              <p className="text-[13px] text-ink-soft">
                {day(u.createdAt)} · {u.circles} {u.circles === 1 ? 'circle' : 'circles'}{u.pro ? ' · Pro' : ''}
              </p>
            </li>
          ))}
        </List>
      )}
    </Card>
  )
}

function Texts({ data }: { data: AdminOverview }) {
  const s = data.settings
  const sent = data.totals.month.textsSent
  return (
    <Card title="Texts this month">
      <p className="mt-1.5 text-[14px] text-ink-soft">
        {s.smsEnabled ? 'Texts are on.' : 'Texts are off for everyone.'} Each organizer can send {s.smsMonthlyLimit} a month.
        {s.smsCostMinor !== null && ` ${sent} sent, about ${money(sent * s.smsCostMinor)}.`}
      </p>
      <h3 className="mt-4 text-[15px] font-semibold">Most texts sent</h3>
      <List empty="No texts this month.">
        {data.sms.topSenders.map((t, i) => (
          <li key={i} className="flex justify-between gap-3 border-b-2 border-surface py-2.5 text-[14px] last:border-0">
            <span className="min-w-0 truncate">{t.email ?? 'Deleted account'}</span>
            <span className="shrink-0 tabular-nums font-semibold">{t.sent}</span>
          </li>
        ))}
      </List>
    </Card>
  )
}

function Settings({ data, onSaved }: { data: AdminOverview; onSaved: (s: AdminOverview['settings']) => void }) {
  const [form, setForm] = useState<SettingsForm>(() => settingsToForm(data.settings))
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  // Unless the admin has typed something not yet saved, so a refresh never wipes it.
  const shown = useRef(data.settings)
  useEffect(() => {
    const before = shown.current
    shown.current = data.settings
    setForm((f) => {
      const edited = parseSettingsForm(f, before)
      return 'changes' in edited && Object.keys(edited.changes).length > 0 ? f : settingsToForm(data.settings)
    })
  }, [data.settings])

  const parsed = parseSettingsForm(form, data.settings)
  const unchanged = 'changes' in parsed && Object.keys(parsed.changes).length === 0

  const save = async () => {
    if (!('changes' in parsed)) { warn(); setNote({ ok: false, text: parsed.error }); return }
    setBusy(true)
    setNote(null)
    try {
      onSaved(await saveSettings(parsed.changes))
      success()
      setNote({ ok: true, text: 'Saved. Every payment, price and text uses these from now on.' })
    } catch (e) {
      warn()
      setNote({ ok: false, text: e instanceof Error ? e.message : "Couldn't save." })
    } finally {
      setBusy(false)
    }
  }

  const field = (key: Exclude<keyof SettingsForm, 'collectEnabled' | 'smsEnabled'>, label: string, unit: string, hint?: string) => (
    <label className="block">
      <span className="text-[14px] font-medium">{label}</span>
      <span className="mt-1 flex items-center gap-2 rounded-2xl bg-page px-4">
        {unit === 'GH₵' && <span className="text-ink-soft">GH₵</span>}
        <input
          inputMode="decimal" value={form[key]}
          onChange={(e) => { setNote(null); setForm({ ...form, [key]: e.target.value }) }}
          className="h-12 min-w-0 flex-1 bg-transparent text-[16px] outline-none"
          placeholder={key === 'smsCostMinor' ? 'Not set' : undefined}
        />
        {unit !== 'GH₵' && <span className="text-ink-soft">{unit}</span>}
      </span>
      {hint && <span className="mt-1 block text-[12px] text-ink-soft">{hint}</span>}
    </label>
  )

  const toggle = (key: 'collectEnabled' | 'smsEnabled', title: string, detail: string) => (
    <button
      type="button" role="switch" aria-checked={form[key]}
      onClick={() => { tap(); setNote(null); setForm({ ...form, [key]: !form[key] }) }}
      className="flex w-full items-center gap-4 py-2 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="block text-[13px] text-ink-soft">{detail}</span>
      </span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${form[key] ? 'bg-(--t)' : 'bg-line'}`}>
        <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow-sm transition-transform ${form[key] ? 'translate-x-5.5' : 'translate-x-0.5'}`} />
      </span>
    </button>
  )

  return (
    <Card title="Settings">
      <div className="mt-4 space-y-4">
        {toggle('collectEnabled', 'Members can pay online', 'Off hides the Pay button in every circle. Payments already started still finish.')}
        {field('circlePercent', "Circle's share of each payment", '%',
          `Paystack takes ${data.settings.paystackPercent}% on top. Members pay both.`)}
        <div className="grid grid-cols-2 gap-3">
          {field('proMonthlyMinor', 'Pro, one month', 'GH₵')}
          {field('proYearlyMinor', 'Pro, one year', 'GH₵')}
        </div>
        {toggle('smsEnabled', 'Texts', 'Off stops every reminder text at once, automatic and sent by hand.')}
        <div className="grid grid-cols-2 gap-3">
          {field('smsMonthlyLimit', 'Texts per organizer a month', 'texts')}
          {field('smsCostMinor', 'Price of one text', 'GH₵', "For the cost estimate only")}
        </div>
      </div>
      {note && <p className={`mt-4 text-[14px] ${note.ok ? 'text-ink-soft' : 'text-late'}`}>{note.text}</p>}
      <Button className="mt-4 w-full" disabled={unchanged || busy} onClick={save}>
        {busy ? <LoaderCircle size={18} className="animate-spin" /> : 'Save changes'}
      </Button>
      <p className="mt-2 text-[12px] text-ink-soft">Each change is saved with your account and the time.</p>
    </Card>
  )
}
