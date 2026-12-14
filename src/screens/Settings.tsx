import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronRight, CloudUpload, DatabaseBackup, Sparkles } from 'lucide-react'
import { lastBackupAt } from '../lib/backup'
import { usePro } from '../lib/pro'
import { supabase, useAccount } from '../lib/cloud'
import { BRAND } from '../lib/theme'
import { PatternBand } from '../components/Art'
import { Logo, PageTitle } from '../components/ui'

const formatDate = (time: number) =>
  new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export default function Settings() {
  const pro = usePro()
  const lastSaved = lastBackupAt()
  const account = useAccount()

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
          {pro ? (
            <Row icon={<Sparkles size={20} />} title="Circle Pro" detail="Active">
              <Check size={20} className="text-(--t-text)" aria-hidden />
            </Row>
          ) : (
            <Link to="/pro" className="block active:bg-line">
              <Row icon={<Sparkles size={20} />} title="Go Pro" detail="More circles, reminders, statements">
                <ChevronRight size={20} className="text-ink-faint" aria-hidden />
              </Row>
            </Link>
          )}
        </li>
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
        <li>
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
      </ul>

      <div className="mt-auto flex flex-col items-center gap-2 px-5 pt-14 text-center">
        <Logo height={26} onLight />
        <p className="text-[14px] text-ink-soft">{account ? 'Saved on this phone and online.' : 'Your data stays on this phone.'}</p>
      </div>
    </div>
  )
}

interface RowProps { icon: ReactNode; title: string; detail: string; warn?: boolean; children: ReactNode }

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
