import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, DatabaseBackup, FolderOpen } from 'lucide-react'
import { db } from '../lib/db'
import {
  type Backup, backupFileName, createBackup, lastBackupAt, parseBackup, rememberBackupSaved, restoreBackup,
} from '../lib/backup'
import { useAccount } from '../lib/cloud'
import { BRAND } from '../lib/theme'
import { goBack } from '../lib/nav'
import { rescheduleAllReminders, saveTextFile, success } from '../lib/native'
import { PatternBand } from '../components/Art'
import { Button, IconButton, PageTitle, Sheet, Toast, useToast } from '../components/ui'

const formatDate = (time: number) =>
  new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

const circleCount = (n: number) => `${n} ${n === 1 ? 'circle' : 'circles'}`

export default function BackupScreen() {
  const navigate = useNavigate()
  const fileInput = useRef<HTMLInputElement>(null)
  const [lastSaved, setLastSaved] = useState(lastBackupAt)
  const [saving, setSaving] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [pending, setPending] = useState<Backup | null>(null) // a checked file, waiting for confirmation
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const account = useAccount()

  const circleIds = useLiveQuery(() => db.circles.toCollection().primaryKeys())

  const save = () => {
    setSaving(true)
    setError(null)
    createBackup()
      .then((backup) => saveTextFile(backupFileName(), JSON.stringify(backup, null, 2)))
      .then((saved) => {
        if (!saved) return
        rememberBackupSaved()
        setLastSaved(Date.now())
        success()
        toast.show('Backup saved')
      })
      .catch(() => setError("Couldn't save the backup. Try again."))
      .finally(() => setSaving(false))
  }

  const readFile = (file: File) => {
    setError(null)
    file
      .text()
      .then((text) => setPending(parseBackup(text)))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't read that file."))
  }

  const restore = () => {
    if (!pending) return
    const backup = pending
    setRestoring(true)
    restoreBackup(backup)
      .then(() => rescheduleAllReminders())
      .then(() => {
        setPending(null)
        success()
        toast.show(`Restored ${circleCount(backup.circles.length)}`)
      })
      .catch(() => {
        setPending(null)
        setError("Couldn't restore. Nothing was changed.")
      })
      .finally(() => setRestoring(false))
  }

  const current = circleIds?.length ?? 0
  const existing = new Set(circleIds ?? [])
  const replacing = pending ? pending.circles.filter((c) => existing.has(c.id)).length : 0
  const adding = pending ? pending.circles.length - replacing : 0

  return (
    <div className="flex min-h-dvh flex-col">
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-8">
          <header className="flex h-12 items-center">
            <IconButton label="Back" onClick={() => goBack(navigate, '/settings')} className="-ml-2"><ArrowLeft size={22} /></IconButton>
          </header>
          <div className="mt-3">
            <PageTitle
              title="Backup"
              subtitle={account
                ? 'Your circles are also saved online. A backup file is an extra copy you keep.'
                : 'Your circles live only on this phone. Keep a copy somewhere safe.'}
            />
          </div>
        </div>
      </PatternBand>

      <div className="pb-safe space-y-4 px-5 pt-8">
        <section aria-labelledby="save-title" className="rounded-[24px] bg-surface p-5">
          <h2 id="save-title" className="font-display text-[20px] font-semibold">Save a backup</h2>
          <p className="mt-1 text-[15px] text-ink-soft">
            {lastSaved ? `Last saved ${formatDate(lastSaved)}` : 'Not backed up yet'}
          </p>
          <Button className="mt-4 w-full" disabled={saving || current === 0} onClick={save}>
            <DatabaseBackup size={18} /> Save backup file
          </Button>
          <p className="mt-3 text-[14px] text-ink-soft">Tip: send it to yourself on WhatsApp or save it to Drive.</p>
        </section>

        <section aria-labelledby="restore-title" className="rounded-[24px] bg-surface p-5">
          <h2 id="restore-title" className="font-display text-[20px] font-semibold">Restore</h2>
          <p className="mt-1 text-[15px] text-ink-soft">Bring circles back from a backup file.</p>
          <Button variant="secondary" className="mt-4 w-full !bg-page" onClick={() => fileInput.current?.click()}>
            <FolderOpen size={18} /> Choose backup file
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = '' // lets the same file be picked again
              if (file) readFile(file)
            }}
          />
        </section>

        {error && (
          <p role="alert" className="rounded-2xl bg-late-soft p-4 text-[15px] font-medium text-late">{error}</p>
        )}
      </div>

      <Toast {...toast.props} />

      <Sheet open={pending !== null} onClose={() => setPending(null)} label="Restore backup">
        {pending && (
          <>
            <h2 className="font-display text-[24px] font-bold">Restore this backup?</h2>
            <p className="mt-1 text-[15px] text-ink-soft">Saved {formatDate(pending.exportedAt)}</p>
            <ul className="mt-4 space-y-1 text-[16px]">
              {adding > 0 && <li><strong>{adding}</strong> new {adding === 1 ? 'circle' : 'circles'} will be added</li>}
              {replacing > 0 && (
                <li><strong>{replacing}</strong> {replacing === 1 ? 'circle' : 'circles'} on this phone will be replaced</li>
              )}
              {current - replacing > 0 && <li className="text-ink-soft">Your other circles stay as they are</li>}
            </ul>
            <div className="mt-6 flex flex-col gap-2 pb-2">
              <Button disabled={restoring} onClick={restore}>Restore</Button>
              <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            </div>
          </>
        )}
      </Sheet>
    </div>
  )
}
