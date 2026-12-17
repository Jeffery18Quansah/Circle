import { useState } from 'react'
import { NAME_MAX, saveMyName, useMyName } from '../lib/profile'
import { success } from '../lib/device'
import { Button, Field, Sheet, inputClass } from './ui'

/** Asks the organizer what to call them. */
export function NameSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="Your name">
      {open && <NameForm onDone={onClose} />}
    </Sheet>
  )
}

function NameForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState(useMyName())
  return (
    <form onSubmit={(e) => { e.preventDefault(); saveMyName(name); success(); onDone() }}>
      <h2 className="mb-4 font-display text-[24px] font-bold">What should we call you?</h2>
      <Field label="Your name" hint="Members see it at the end of SMS reminders you send.">
        <input className={inputClass} value={name} maxLength={NAME_MAX} autoComplete="name" onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="mt-6 flex flex-col gap-2 pb-2">
        <Button type="submit" disabled={!name.trim()}>Save</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  )
}
