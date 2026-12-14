import { THEMES, themeByKey } from '../lib/theme'
import { tap } from '../lib/native'
import { Swatch } from './Art'

interface Props {
  value: string // theme key
  onChange: (key: string) => void
}

/** The row of colour swatches that sets a circle's look. */
export function ThemePicker({ value, onChange }: Props) {
  return (
    <fieldset>
      <legend className="mb-1 text-[15px] font-semibold">Look</legend>
      <p className="mb-3 text-[14px] text-ink-soft">{themeByKey(value).name}. It colours this circle everywhere in the app.</p>
      <div className="flex flex-wrap gap-3">
        {THEMES.map((t) => (
          <button
            key={t.key} type="button" onClick={() => { onChange(t.key); tap() }}
            aria-label={t.name} aria-pressed={value === t.key}
            className="rounded-full p-[3px] transition"
            style={{ boxShadow: value === t.key ? `0 0 0 2.5px ${t.base}` : undefined }}
          >
            <Swatch theme={t} size={42} />
          </button>
        ))}
      </div>
    </fieldset>
  )
}
