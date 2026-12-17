import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { rolldown } from 'rolldown'

it('the server has the latest push rules (if this fails: npm run build:functions)', async () => {
  const bundle = await rolldown({ input: 'src/lib/push-plan.ts' })
  const { output } = await bundle.generate({ format: 'esm' })
  const lines = (s: string) => s.replace(/\r\n/g, '\n').trim()
  expect(lines(readFileSync('supabase/functions/_shared/push-plan.js', 'utf8'))).toBe(lines(output[0].code))
})
