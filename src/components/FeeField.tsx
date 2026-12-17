import type { FeeType } from '../lib/db'
import { currencySymbol } from '../lib/circle'
import { inputClass } from './ui'

interface Props {
  feeType: FeeType | ''           // '' means no fee
  feeValue: string
  currency: string
  onChange: (feeType: FeeType | '', feeValue: string) => void
}

const OPTIONS: { value: FeeType | ''; label: string }[] = [
  { value: '', label: 'None' },
  { value: 'fixed', label: 'Amount' },
  { value: 'percent', label: '% of pot' },
]

/** The organizer's cut, taken from each payout: none, a fixed amount, or a share of the pot. */
export function FeeField({ feeType, feeValue, currency, onChange }: Props) {
  return (
    <fieldset>
      <legend className="mb-2 text-[15px] font-semibold">Organizer's cut</legend>
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface p-1">
        {OPTIONS.map((o) => (
          <button
            key={o.label} type="button" onClick={() => onChange(o.value, o.value ? feeValue : '')} aria-pressed={feeType === o.value}
            className={`h-11 rounded-xl text-[15px] font-semibold transition ${feeType === o.value ? 'bg-(--t) text-(--t-on)' : 'text-ink-soft'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {feeType && (
        <div className="relative mt-2">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[17px] font-semibold text-ink-soft">
            {feeType === 'percent' ? '%' : currencySymbol(currency)}
          </span>
          <input
            className={`${inputClass} tnum !pl-12`} inputMode="decimal" value={feeValue}
            onChange={(e) => onChange(feeType, e.target.value.replace(/[^\d.]/g, ''))}
            placeholder={feeType === 'percent' ? '2' : '20'} aria-label="Organizer's cut"
          />
        </div>
      )}
      <p className="mt-2 text-[14px] text-ink-soft">
        {feeType ? 'Taken from each payout before it goes to the person collecting.' : 'Nothing is taken from payouts.'}
      </p>
    </fieldset>
  )
}

/** A fee as saved: only when a type and a positive value are given. */
export const feeToSave = (feeType: FeeType | '', feeValue: string) =>
  feeType && Number(feeValue) > 0 ? { feeType, feeValue: Number(feeValue) } : { feeType: undefined, feeValue: undefined }
