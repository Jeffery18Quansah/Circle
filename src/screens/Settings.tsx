import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { checkAdmin } from '../lib/admin'
import { LegalLinks } from '../components/Legal'
import { Bell, ChartColumn, ChevronRight, CircleHelp, UsersRound, Vibrate, CloudUpload, DatabaseBackup, Download, Sparkles, UserRound } from 'lucide-react'
import { lastBackupAt } from '../lib/backup'
import { useProUntil } from '../lib/pro'
import { install, useInstallWay } from '../lib/install'
import { supabase, useAccount } from '../lib/cloud'
import { pushConfigured } from '../lib/push'
import { useMyName } from '../lib/profile'
import { hapticsEnabled, setHapticsEnabled } from '../lib/device'
import { NameSheet } from '../components/NameSheet'
import { BRAND } from '../lib/theme'
import { PatternBand } from '../components/Art'
import { AndroidSteps, IPhoneSteps } from '../components/InstallPrompt'
import { Logo, PageTitle } from '../components/ui'

const formatDate = (time: number) =>
  new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export default function Settings() {
  const proUntil = useProUntil()
  const installWay = useInstallWay()
  const lastSaved = lastBackupAt()
  const account = useAccount()
  const name = useMyName()
  const [naming, setNaming] = useState(false)
  const [haptics, setHaptics] = useState(hapticsEnabled)
  // Only shows the link; the server decides again on every admin call.
  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    let live = true
    if (account) checkAdmin().then((yes) => { if (live) setAdmin(yes) })
    else setAdmin(false)
    return () => { live = false }
  }, [account?.id])

  return (
    <div className="pb-tabbar flex min-h-dvh flex-col">
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-8">
          <div className="h-12" />
          <PageTitle title="Settings" />
        </div>
      </PatternBand>

      <ul className="mx-5 mt-8 overflow-hidden rounded-[22px] bg-surface">
        <li className="border-b-2 border-page">
          <button onClick={() => setNaming(true)} className="block w-full text-left active:bg-line">
            <Row icon={<UserRound size={20} />} title="Your name" detail={name || 'Add your name'}>
              <ChevronRight size={20} className="text-ink-faint" aria-hidden />
            </Row>
          </button>
        </li>
        <li className="border-b-2 border-page">
          <Link to="/pro" className="block active:bg-line">
            <Row
              icon={<Sparkles size={20} />}
              title={proUntil ? 'Circle Pro' : 'Go Pro'}
              detail={proUntil ? `Until ${formatDate(proUntil)}` : 'More circles and statements'}
            >
              <ChevronRight size={20} className="text-ink-faint" aria-hidden />
            </Row>
          </Link>
        </li>
        {installWay && (
          <li className="border-b-2 border-page">
            {installWay === 'button' ? (
              <button onClick={install} className="block w-full text-left active:bg-line">
                <Row icon={<Download size={20} />} title="Install Circle" detail="Put it on your home screen">
                  <ChevronRight size={20} className="text-ink-faint" aria-hidden />
                </Row>
              </button>
            ) : (
              <Row icon={<Download size={20} />} title="Install Circle" detail={installWay === 'iphone' ? <IPhoneSteps /> : <AndroidSteps />}>{null}</Row>
            )}
          </li>
        )}
        {supabase && (
          <li className="border-b-2 border-page">
            <Link to="/account" className="block active:bg-line">
              <Row
                icon={<CloudUpload size={20} />}
                title="Account"
                detail={account ? account.email ?? 'Signed in' : 'Sign in to save circles online'}
              >
                <ChevronRight size={20} className="text-ink-faint" aria-hidden />
              </Row>
            </Link>
          </li>
        )}
        {supabase && (
          <li className="border-b-2 border-page">
            <Link to="/groups" className="block active:bg-line">
              <Row icon={<UsersRound size={20} />} title="My groups" detail="Circles you're a member of, from any organizer">
                <ChevronRight size={20} className="text-ink-faint" aria-hidden />
              </Row>
            </Link>
          </li>
        )}
        {pushConfigured && (
          <li className="border-b-2 border-page">
            <Link to="/notifications" className="block active:bg-line">
              <Row
                icon={<Bell size={20} />}
                title="Notifications"
                detail="Reminders, payments, and payouts"
              >
                <ChevronRight size={20} className="text-ink-faint" aria-hidden />
              </Row>
            </Link>
          </li>
        )}
        <li className="border-b-2 border-page">
          <button
            role="switch" aria-checked={haptics}
            onClick={() => { setHapticsEnabled(!haptics); setHaptics(!haptics) }}
            className="block w-full text-left active:bg-line"
          >
            <Row icon={<Vibrate size={20} />} title="Vibration" detail="A light buzz when you tap, save or send">
              <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${haptics ? 'bg-(--t)' : 'bg-line'}`} aria-hidden>
                <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-[left] ${haptics ? 'left-[22px]' : 'left-0.5'}`} />
              </span>
            </Row>
          </button>
        </li>
        <li className="border-b-2 border-page">
          <Link to="/backup" className="block active:bg-line">
            <Row
              icon={<DatabaseBackup size={20} />}
              title="Backup"
              detail={lastSaved ? `Last saved ${formatDate(lastSaved)}` : 'Not backed up yet'}
              warn={!lastSaved}
            >
              <ChevronRight size={20} className="text-ink-faint" aria-hidden />
            </Row>
          </Link>
        </li>
        <li>
          <Link to="/help" className="block active:bg-line">
            <Row icon={<CircleHelp size={20} />} title="How Circle works" detail="The basics, and every feature explained">
              <ChevronRight size={20} className="text-ink-faint" aria-hidden />
            </Row>
          </Link>
        </li>
      </ul>
      {admin && (
        <ul className="mx-5 mt-4 overflow-hidden rounded-[22px] bg-surface">
          <li>
            <Link to="/admin" className="block active:bg-line">
              <Row icon={<ChartColumn size={20} />} title="Admin" detail="Circle's money, payments and texts">
                <ChevronRight size={20} className="text-ink-faint" aria-hidden />
              </Row>
            </Link>
          </li>
        </ul>
      )}
      <NameSheet open={naming} onClose={() => setNaming(false)} />

      <div className="mt-auto flex flex-col items-center gap-2 px-5 pt-14 text-center">
        <Logo height={26} onLight />
        <p className="text-[14px] text-ink-soft">{account ? 'Saved on this phone and online.' : 'Your data stays on this phone.'}</p>
        <LegalLinks />
      </div>
    </div>
  )
}

interface RowProps { icon: ReactNode; title: string; detail: ReactNode; warn?: boolean; children: ReactNode }

function Row({ icon, title, detail, warn = false, children }: RowProps) {
  return (
    <div className="flex min-h-16 items-center gap-3.5 px-4 py-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-page text-(--t-text)">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-medium">{title}</span>
        <span className={`block text-[14px] ${warn ? 'font-semibold text-late' : 'text-ink-soft'}`}>{detail}</span>
      </span>
      {children}
    </div>
  )
}
