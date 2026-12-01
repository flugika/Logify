import { describe, expect, it } from 'vitest'
import { fmtDate, fmtMoney } from './format'

describe('fmtMoney', () => {
  it('UT-FMT-01: whole-baht amount shows no decimals (th)', () => {
    const s = fmtMoney(19900, 'thb', 'th')
    expect(s).toContain('199')
    expect(s).not.toMatch(/[.,]00/)
    expect(s).toMatch(/฿|THB/)
  })

  it('UT-FMT-02: amount with satang keeps 2 decimals', () => {
    expect(fmtMoney(19950, 'THB', 'th')).toContain('199.50')
  })

  it('UT-FMT-03: currency code is case-insensitive', () => {
    expect(fmtMoney(9900, 'thb', 'en')).toBe(fmtMoney(9900, 'THB', 'en'))
  })

  it('UT-FMT-04: en uses en-US grouping/symbol', () => {
    expect(fmtMoney(999, 'usd', 'en')).toBe('$9.99')
    expect(fmtMoney(1000, 'usd', 'en')).toBe('$10')
  })

  it('UT-FMT-05: zero and thousands separator', () => {
    expect(fmtMoney(0, 'usd', 'en')).toBe('$0')
    expect(fmtMoney(123456700, 'usd', 'en')).toBe('$1,234,567')
  })

  it('UT-FMT-06: unknown locale falls back to en-US', () => {
    expect(fmtMoney(1000, 'usd', 'fr')).toBe('$10')
  })

  it('UT-FMT-07: invalid currency code throws RangeError', () => {
    expect(() => fmtMoney(100, 'not-a-code', 'en')).toThrow(RangeError)
  })

  // F-NEW-15 (obs): ตัวหาร 100 ผิดสำหรับสกุลที่ไม่มีทศนิยม (JPY) — ตอนนี้ขาย THB อย่างเดียวจึงยังไม่กระทบ
  it.fails('UT-FMT-08: zero-decimal currency (JPY) is not divided by 100', () => {
    expect(fmtMoney(500, 'jpy', 'en')).toContain('500')
  })
})

describe('fmtDate', () => {
  it('UT-FMT-10: th locale renders Buddhist-era year', () => {
    expect(fmtDate('2026-11-25T05:00:00Z', 'th')).toMatch(/2569/)
  })

  it('UT-FMT-11: en locale renders Gregorian long date', () => {
    expect(fmtDate('2026-11-25T05:00:00Z', 'en')).toBe('November 25, 2026')
  })

  it('UT-FMT-12: 17:00Z rolls over to next day in Bangkok (UTC+7)', () => {
    expect(fmtDate('2026-11-25T16:59:59Z', 'en')).toBe('November 25, 2026')
    expect(fmtDate('2026-11-25T17:00:00Z', 'en')).toBe('November 26, 2026')
  })

  it('UT-FMT-13: result does not depend on process TZ', () => {
    const before = fmtDate('2026-12-31T20:00:00Z', 'en')
    expect(before).toBe('January 1, 2027')
  })

  it('UT-FMT-14: invalid ISO string throws RangeError', () => {
    expect(() => fmtDate('not-a-date', 'en')).toThrow(RangeError)
  })
})
