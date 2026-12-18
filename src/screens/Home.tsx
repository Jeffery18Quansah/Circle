import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router-dom'
import { BellRing, FileText, Plus, Share2, Smartphone, X } from 'lucide-react'
import {
  daysUntil, dueDate, finalStatementText, firstName, formatMoney, loadAllSnapshots, relativeDue, reminderText, ringBeads,
  roundSummaryText, turnName,
  type Snapshot,
} from '../lib/circle'
import { FREE_CIRCLE_LIMIT, countsTowardLimit, usePro } from '../lib/pro'
import { useReports } from '../lib/reports'
import { BRAND, getTheme, themeVars } from '../lib/theme'
import { Ring } from '../components/Ring'
import { Gathering, PatternBand, PatternFill } from '../components/Art'
import { ChaseList } from '../components/ChaseList'
import { RemindSheet } from '../components/RemindButton'
import { SwipeHint, SwipeRow, useSwipeHint, type SwipeAction } from '../components/SwipeRow'
import { shareText } from '../lib/device'
import { useAccount } from '../lib/cloud'
import { missingLinkNote, useMemberLink, withMemberLink } from '../lib/share-links'
import { useMyName } from '../lib/profile'
import { NameSheet } from '../components/NameSheet'
import { Button, IconButton, Logo, Toast, useToast } from '../components/ui'
import { canCollect, useMyGroups } from '../lib/online'
import { markSeen, useSeen } from '../lib/news'
import { GroupRow } from './Groups'

export default function Home() {
  const navigate = useNavigate()
  const pro = usePro()
  const rows = useLiveQuery(loadAllSnapshots)
  const reports = useReports()
  const swipeHint = useSwipeHint()
  const name = useMyName()
  const toast = useToast()
  const [naming, setNaming] = useState(false)

  const ownCount = rows?.filter((r) => countsTowardLimit(r.circle)).length ?? 0
  const startNew = () => navigate(!pro && ownCount >= FREE_CIRCLE_LIMIT ? '/pro?from=new' : '/new')

  if (!rows) return null

  const active = rows.filter((r) => r.circle.status === 'active')
  const done = rows.filter((r) => r.circle.status === 'complete')
  const empty = rows.length === 0

  return (
    <div className="pb-tabbar min-h-dvh">
      <PatternBand theme={BRAND}>
        <div className={`pt-safe px-5 ${empty ? 'pb-2' : 'pb-9'}`}>
          <header className="flex h-12 items-center justify-between">
            <Logo height={30} />
            {pro ? (
              <span className="rounded-full bg-(--t-accent) px-3 py-1 text-[13px] font-bold text-(--t-accent-on)">Pro</span>
            ) : (
              <Link to="/pro" className="rounded-full bg-white px-4 py-2 text-[14px] font-bold text-(--t-deep)">Go Pro</Link>
            )}
          </header>
          {empty ? (
            <Gathering theme={BRAND} className="mx-auto mt-4 w-full max-w-[360px]" />
          ) : (
            <>
              <h1 className="mt-7 font-display text-[36px] font-bold leading-[1.05] tracking-tight break-words">{name ? `Hi ${firstName(name)}` : 'Your circles'}</h1>
              <p className="mt-2 text-[16px] opacity-85">{summaryLine(rows)}</p>
              {!name && (
                <button onClick={() => setNaming(true)} className="mt-1 h-10 text-[15px] font-semibold underline underline-offset-4">
                  What should we call you?
                </button>
              )}
            </>
          )}
        </div>
      </PatternBand>

      <Toast {...toast.props} offset={136} />
      <NameSheet open={naming} onClose={() => setNaming(false)} />

      {empty ? (
        <>
          <Empty onCreate={startNew} />
          <MyGroups />
        </>
      ) : (
        <div className="px-5 pt-8">
          <CollectNews rows={active} />
          <ChaseList rows={rows} />
          <SwipeHint what="a circle" className="mb-2" />
          <ul className="space-y-3">
            {active.map((r, i) => (
              <CircleRow key={r.circle.id} snapshot={r} onNote={toast.show} peek={swipeHint && i === 0} toConfirm={reports.filter((p) => p.circleId === r.circle.id).length} />
            ))}
          </ul>

          {done.length > 0 && (
            <>
              <h2 className="mt-10 font-display text-[20px] font-semibold">Finished</h2>
              <ul className="mt-3 space-y-3">
                {done.map((r) => <CircleRow key={r.circle.id} snapshot={r} onNote={toast.show} />)}
              </ul>
            </>
          )}

          <div className="-mx-5"><MyGroups /></div>

          <div className="bottom-tabbar pointer-events-none fixed inset-x-0 z-20 mx-auto flex max-w-md justify-end px-5 pb-4">
            <Button onClick={startNew} className="pointer-events-auto shadow-[0_12px_28px_-10px_rgba(37,71,208,.75)]">
              <Plus size={20} strokeWidth={2.5} /> New circle
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Groups other organizers run that you're a member of (see My groups). */
function MyGroups() {
  const groups = useMyGroups()
  if (groups.length === 0) return null
  return (
    <section className="px-5 pt-10">
      <h2 className="font-display text-[20px] font-semibold">Groups you're in</h2>
      <ul className="mt-3 overflow-hidden rounded-[22px] bg-surface">
        {groups.map((g, i) => <GroupRow key={`${g.token ?? g.name}:${i}`} group={g} />)}
      </ul>
    </section>
  )
}

/** Shown once: members can now pay the organizer in the app. */
function CollectNews({ rows }: { rows: Snapshot[] }) {
  const seen = useSeen('collect-card')
  const target = rows.find((r) => canCollect(r.circle.currency) && !r.circle.sample)
  if (seen || !target) return null
  return (
    <section className="relative mb-6 rounded-[24px] bg-(--t-soft) p-5 pr-12" style={themeVars(BRAND)} aria-label="New in Circle">
      <span className="rounded-full bg-(--t) px-2.5 py-0.5 text-[12px] font-bold text-(--t-on)">New</span>
      <h2 className="mt-2 font-display text-[20px] font-semibold leading-tight">Members can pay you in the app</h2>
      <p className="mt-1 text-[15px] text-ink-soft">
        With mobile money or card, from their member link. It's recorded for you, and paid to your own MoMo or bank account. Free for you.
      </p>
      <Link
        to={`/c/${target.circle.id}?collect=1`}
        onClick={() => markSeen('collect-card')}
        className="mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-(--t) px-5 text-[15px] font-semibold text-(--t-on) active:bg-(--t-deep)"
      >
        <Smartphone size={18} /> Set it up
      </Link>
      <IconButton label="Hide this" className="!absolute right-2 top-2" onClick={() => markSeen('collect-card')}><X size={18} /></IconButton>
    </section>
  )
}

function summaryLine(rows: Snapshot[]) {
  const active = rows.filter((r) => r.circle.status === 'active')
  const owing = rows.reduce((sum, r) => sum + r.unpaid.length + r.owed.length, 0)
  if (active.length === 0 && owing === 0) return 'All done. Start a new circle when you’re ready.'
  if (owing === 0) return 'Everyone is paid up.'
  const soon = active.filter((r) => daysUntil(dueDate(r.circle, r.circle.currentRound)) <= 7).length
  const unpaid = `${owing} unpaid`
  return soon ? `${unpaid} · ${soon} ${soon === 1 ? 'collection' : 'collections'} this week` : unpaid
}

interface CircleRowProps { snapshot: Snapshot; onNote: (message: string) => void; toConfirm?: number; peek?: boolean }

function CircleRow({ snapshot, onNote, toConfirm = 0, peek }: CircleRowProps) {
  const { circle, members, paidIds, unpaid, owed, ledger } = snapshot
  const [reminding, setReminding] = useState(false)
  const account = useAccount()
  // A finished circle's statement goes out without the link, so don't make one for it.
  const memberLink = useMemberLink(circle.status === 'complete' ? null : circle.id)
  const shareToGroup = (text: string) => {
    shareText(withMemberLink(text, memberLink))
    const note = missingLinkNote(memberLink, account !== null)
    if (note) onNote(note)
  }
  const theme = getTheme(circle.color)
  const complete = circle.status === 'complete'
  const turn = ledger.turns[circle.currentRound]
  const ring = ringBeads(ledger.turns, paidIds)
  const due = dueDate(circle, circle.currentRound)
  const late = !complete && daysUntil(due) < 0 && paidIds.size < members.length
  const share = complete ? 1 : paidIds.size / Math.max(members.length, 1)
  const actions: SwipeAction[] = [
    complete
      ? { label: 'Statement', icon: FileText, onClick: () => { shareText(finalStatementText(snapshot)) } }
      : { label: 'Share', icon: Share2, onClick: () => shareToGroup(roundSummaryText(snapshot)) },
    ...(unpaid.length + owed.length > 0 ? [{ label: 'Remind', icon: BellRing, onClick: () => setReminding(true), main: true }] : []),
  ]
  return (
    <li style={themeVars(theme)} className="overflow-hidden rounded-[24px]">
      <SwipeRow name={circle.name} actions={actions} peek={peek} className="bg-surface">
        <Link
          to={`/c/${circle.id}`}
          draggable={false}
          className="flex items-center gap-4 p-2.5 pr-4 transition focus-visible:!-outline-offset-4 active:bg-line"
        >
          <div className="relative isolate grid size-[84px] shrink-0 place-items-center overflow-hidden rounded-[18px] bg-(--t)">
            <PatternFill theme={theme} fade={false} scale={0.7} />
            <Ring members={ring.beads} paidIds={ring.paid} recipientPosition={circle.currentRound} theme={theme} size={68} labels={false} complete={complete} />
          </div>
          <div className="min-w-0 flex-1 py-1">
            <div className="flex items-baseline gap-2">
              <h3 className="truncate font-display text-[18px] font-semibold leading-tight">{circle.name}</h3>
              {circle.sample && <span className="shrink-0 text-[12px] font-medium text-ink-faint">Sample</span>}
            </div>
            <p className="mt-1 truncate text-[15px] text-ink-soft">
              {complete ? (
                'Complete'
              ) : (
                <>
                  {turnName(turn, firstName)}{' '}
                  <span className="tnum font-semibold text-ink">{formatMoney(ledger.pot, circle.currency)}</span>{' '}
                  <span className={late ? 'font-semibold text-late' : ''}>{relativeDue(due)}</span>
                </>
              )}
            </p>
            <div className="mt-2.5 flex items-center gap-2.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-(--t)" style={{ width: `${share * 100}%` }} />
              </div>
              <span className="tnum text-[13px] text-ink-faint">
                {complete ? 'Done' : `${paidIds.size}/${members.length}`}
                {owed.length > 0 && <span className="font-semibold text-late"> · {owed.length} owed</span>}
                {toConfirm > 0 && <span className="font-semibold text-(--t-text)"> · {toConfirm} to confirm</span>}
              </span>
            </div>
          </div>
        </Link>
      </SwipeRow>
      <RemindSheet
        target={reminding ? 'choose' : null} onClose={() => setReminding(false)} snapshot={snapshot}
        onGroup={() => shareToGroup(reminderText(snapshot))}
      />
    </li>
  )
}

function Empty({ onCreate }: { onCreate: () => void }) {
  const navigate = useNavigate()
  return (
    <div className="px-5 pt-10">
      <h1 className="font-display text-[34px] font-bold leading-[1.05] tracking-tight">Run your susu without the notebook</h1>
      <p className="mt-3 text-[17px] leading-relaxed text-ink-soft">
        Track who’s paid and whose turn it is. Share updates on WhatsApp.
      </p>
      <div className="mt-8 flex flex-col gap-3">
        <Button onClick={onCreate}><Plus size={20} strokeWidth={2.5} /> Create a circle</Button>
        {import.meta.env.DEV && (
          <Button
            variant="secondary"
            onClick={async () => {
              // Loaded on demand so the demo data never ships in production builds.
              const { createSampleCircle } = await import('../lib/sample')
              navigate(`/c/${await createSampleCircle()}`)
            }}
          >
            Try a sample circle
          </Button>
        )}
        <Link to="/help" className="py-2 text-center text-[15px] font-semibold text-(--t-text)">
          How Circle works
        </Link>
        <Link to="/backup" className="py-2 text-center text-[15px] font-semibold text-ink-soft">
          Restore from a backup
        </Link>
      </div>
    </div>
  )
}
