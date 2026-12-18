import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Bell, ChevronRight, Phone, Plus, X } from 'lucide-react'
import { supabase, useAccount } from '../lib/cloud'
import { forgetPhone, loadMyGroups, provedPhones, refreshMyGroups, showPhone, type MyGroup } from '../lib/online'
import { pushConfigured } from '../lib/push'
import { formatMoney } from '../lib/rounds'
import { BRAND, getTheme } from '../lib/theme'
import { goBack } from '../lib/nav'
import { tap } from '../lib/device'
import { PatternBand } from '../components/Art'
import { PhoneProof } from '../components/PhoneProof'
import { Button, IconButton, PageTitle } from '../components/ui'

type State = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; phones: string[]; groups: MyGroup[] }

/** The circles you're a member of, from any organizer, found by the phone numbers you've proved are yours. */
export default function Groups() {
  const navigate = useNavigate()
  const account = useAccount()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [adding, setAdding] = useState(false)

  const load = () => {
    Promise.all([provedPhones(), loadMyGroups()])
      .then(([phones, groups]) => setState({ status: 'ready', phones, groups }))
      .catch(() => setState({ status: 'failed' }))
  }

  useEffect(() => {
    if (account) load()
  }, [account?.id])

  const proved = () => {
    setAdding(false)
    load()
    refreshMyGroups()
  }

  const remove = (phone: string) => {
    tap()
    forgetPhone(phone).then(proved).catch(() => { /* offline: the row stays */ })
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
            <PageTitle title="My groups" subtitle="Circles you're a member of, from any organizer." />
          </div>
        </div>
      </PatternBand>

      <div className="pb-safe space-y-4 px-5 pt-8" aria-live="polite">
        {!supabase ? (
          <p className="rounded-[24px] bg-surface p-5 text-[16px] text-ink-soft">This version of the app has no accounts.</p>
        ) : !account ? (
          <section className="rounded-[24px] bg-surface p-5">
            <p className="text-[16px]">Sign in to see every circle you're in, and to hear when your payments go through.</p>
            <Button className="mt-4 w-full" onClick={() => navigate('/account?next=groups')}>Sign in</Button>
          </section>
        ) : state.status === 'loading' ? (
          <p className="rounded-[24px] bg-surface p-5 text-[16px] text-ink-soft">Looking for your groups…</p>
        ) : state.status === 'failed' ? (
          <section className="rounded-[24px] bg-surface p-5">
            <p className="text-[16px] text-late">Couldn't load your groups. Check your connection.</p>
            <Button variant="secondary" className="mt-4 w-full" onClick={() => { setState({ status: 'loading' }); load() }}>Try again</Button>
          </section>
        ) : state.phones.length === 0 || adding ? (
          <section className="rounded-[24px] bg-surface p-5">
            <p className="mb-4 text-[16px] leading-relaxed">
              Organizers add you by phone number. Confirm yours, and every circle you're in shows up here.
            </p>
            <PhoneProof onProved={proved} />
            {adding && <Button variant="ghost" className="mt-2 w-full" onClick={() => setAdding(false)}>Cancel</Button>}
          </section>
        ) : (
          <>
            {state.groups.length === 0 ? (
              <p className="rounded-[24px] bg-surface p-5 text-[16px] leading-relaxed text-ink-soft">
                No circles found for your number yet. Your organizer may have saved a different number for you,
                or keeps the circle only on their phone. Ask them to check.
              </p>
            ) : (
              <ul className="overflow-hidden rounded-[22px] bg-surface">
                {state.groups.map((g, i) => <GroupRow key={`${g.token ?? g.name}:${i}`} group={g} />)}
              </ul>
            )}

            <section className="rounded-[22px] bg-surface">
              <h2 className="px-4 pt-4 text-[15px] font-semibold">Your numbers</h2>
              <ul className="mt-1">
                {state.phones.map((p) => (
                  <li key={p} className="flex min-h-14 items-center gap-3 border-b-2 border-page px-4 last:border-0">
                    <Phone size={18} className="text-ink-faint" aria-hidden />
                    <span className="tnum flex-1 text-[16px]">{showPhone(p)}</span>
                    <IconButton label={`Remove ${showPhone(p)}`} onClick={() => remove(p)}><X size={18} /></IconButton>
                  </li>
                ))}
              </ul>
              <Button variant="ghost" className="w-full" onClick={() => setAdding(true)}><Plus size={18} /> Add a number</Button>
            </section>

            {pushConfigured && (
              <Link to="/notifications" className="flex items-center gap-3 rounded-[22px] bg-surface p-4 active:bg-line">
                <Bell size={20} className="text-(--t-text)" aria-hidden />
                <span className="flex-1 text-[15px]">Turn on notifications to hear when a payment you make goes through.</span>
                <ChevronRight size={20} className="text-ink-faint" aria-hidden />
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export function GroupRow({ group: g }: { group: MyGroup }) {
  const theme = getTheme(g.color)
  const body = (
    <>
      <span className="size-9 shrink-0 rounded-full" style={{ background: theme.base }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-medium">{g.name}</span>
        <span className="block text-[14px] text-ink-soft">
          {g.token
            ? `${g.memberName} · ${formatMoney(g.amount, g.currency)} each${g.status === 'complete' ? ' · finished' : ''}`
            : "Your organizer hasn't shared this circle's page yet"}
        </span>
      </span>
      {g.token && <ChevronRight size={20} className="text-ink-faint" aria-hidden />}
    </>
  )
  return (
    <li className="border-b-2 border-page last:border-0">
      {g.token ? (
        // The member page is its own small site (view.html), so a full page load.
        <a href={`/v/${g.token}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5 active:bg-line">{body}</a>
      ) : (
        <div className="flex min-h-16 items-center gap-3 px-4 py-2.5">{body}</div>
      )}
    </li>
  )
}
