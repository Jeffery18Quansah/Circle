import { describe, expect, it } from 'vitest'
import { money, parseSettingsForm, settingsToForm, type AdminSettings } from './admin'

const current: AdminSettings = {
  collectEnabled: true, circlePercent: 2, paystackPercent: 1.95, capMinor: null,
  proMonthlyMinor: 2000, proYearlyMinor: 20000,
  smsEnabled: false, smsMonthlyLimit: 100, smsCostMinor: null,
}

describe('money', () => {
  it('shows pesewas as cedis', () => {
    expect(money(123456)).toBe('GH₵1,234.56')
    expect(money(0)).toBe('GH₵0.00')
    expect(money(5)).toBe('GH₵0.05')
  })
})

describe('parseSettingsForm', () => {
  const form = (over: Partial<Record<string, string | boolean>> = {}) => ({ ...settingsToForm(current), ...over })

  it('returns nothing when nothing changed', () => {
    expect(parseSettingsForm(form(), current)).toEqual({ changes: {} })
  })

  it('returns only the changed keys, prices in pesewas', () => {
    expect(parseSettingsForm(form({ proMonthlyMinor: '25', circlePercent: '2.5', smsEnabled: true }), current))
      .toEqual({ changes: { proMonthlyMinor: 2500, circlePercent: 2.5, smsEnabled: true } })
  })

  it('takes a blank SMS price as not set, and a price in cedis', () => {
    const withCost = { ...current, smsCostMinor: 4 }
    expect(parseSettingsForm({ ...settingsToForm(withCost), smsCostMinor: '' }, withCost)).toEqual({ changes: { smsCostMinor: null } })
    expect(parseSettingsForm(form({ smsCostMinor: '0.035' }), current)).toEqual({ changes: { smsCostMinor: 3.5 } })
    expect(parseSettingsForm(form({ smsCostMinor: '0.00001' }), current)).toEqual({ error: expect.stringMatching(/SMS/) })
    expect(settingsToForm({ ...current, smsCostMinor: 2.5 }).smsCostMinor).toBe('0.025')
    expect(settingsToForm({ ...current, smsCostMinor: 4 }).smsCostMinor).toBe('0.04')
    expect(settingsToForm({ ...current, smsCostMinor: 2.55 }).smsCostMinor).toBe('0.0255')
    expect(parseSettingsForm(form({ smsCostMinor: '0.03' }), current)).toEqual({ changes: { smsCostMinor: 3 } })
  })

  it('rejects values the server would refuse', () => {
    expect(parseSettingsForm(form({ circlePercent: '20' }), current)).toHaveProperty('error')
    expect(parseSettingsForm(form({ circlePercent: '-1' }), current)).toHaveProperty('error')
    expect(parseSettingsForm(form({ circlePercent: 'abc' }), current)).toHaveProperty('error')
    expect(parseSettingsForm(form({ circlePercent: '' }), current)).toHaveProperty('error')
    expect(parseSettingsForm(form({ proYearlyMinor: '0' }), current)).toHaveProperty('error')
    expect(parseSettingsForm(form({ proYearlyMinor: '10.005' }), current)).toHaveProperty('error')
    expect(parseSettingsForm(form({ smsMonthlyLimit: '-3' }), current)).toHaveProperty('error')
    expect(parseSettingsForm(form({ smsMonthlyLimit: '2.5' }), current)).toHaveProperty('error')
  })

  it('accepts a limit of zero', () => {
    expect(parseSettingsForm(form({ smsMonthlyLimit: '0' }), current)).toEqual({ changes: { smsMonthlyLimit: 0 } })
  })
})
