import { describe, expect, it } from 'vitest'
import { signedByPaystack } from './signature'

// echo -n '{"event":"charge.success"}' | openssl dgst -sha512 -hmac 'test-secret'
const BODY = '{"event":"charge.success"}'
const SIGNATURE = '0861102181906ba2d5f530f49297dbec285c6a0571f5d3d5034a6635bf2d2c737fc568f2e420aafacd8dd7273220527f363f7ee2af2509d04eed234f7cb3390a'

describe('signedByPaystack', () => {
  it('accepts a correct signature', async () => {
    expect(await signedByPaystack(BODY, SIGNATURE, 'test-secret')).toBe(true)
  })
  it('refuses a changed body, another key, or no signature', async () => {
    expect(await signedByPaystack(BODY + ' ', SIGNATURE, 'test-secret')).toBe(false)
    expect(await signedByPaystack(BODY, SIGNATURE, 'other')).toBe(false)
    expect(await signedByPaystack(BODY, null, 'test-secret')).toBe(false)
    expect(await signedByPaystack(BODY, SIGNATURE, '')).toBe(false)
  })
})
