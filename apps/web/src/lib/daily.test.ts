import { afterEach, describe, expect, it, vi } from 'vitest'
import { hash32, monthlyShuffle, pickItemForDay, thaiDay, thaiDayOfMonth, thaiMonthKey } from './daily'

afterEach(() => vi.useRealTimers())

describe('Thai calendar helpers', () => {
  it('UT-DAILY-01: day flips at 17:00Z (00:00 Thai), independent of machine TZ', () => {
    expect(thaiDay(new Date('2026-11-25T16:59:59.999Z'))).toBe('2026-11-25')
    expect(thaiDay(new Date('2026-11-25T17:00:00Z'))).toBe('2026-11-26')
  })
  it('UT-DAILY-02: month and year rollover', () => {
    expect(thaiDay(new Date('2026-11-30T17:00:00Z'))).toBe('2026-12-01')
    expect(thaiDay(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01')
    expect(thaiMonthKey(new Date('2026-12-31T16:59:00Z'))).toBe('202612')
    expect(thaiMonthKey(new Date('2026-12-31T17:00:00Z'))).toBe('202701')
  })
  it('UT-DAILY-03: leap day', () => {
    expect(thaiDay(new Date('2028-02-28T17:00:00Z'))).toBe('2028-02-29')
    expect(thaiDay(new Date('2028-02-29T17:00:00Z'))).toBe('2028-03-01')
  })
  it('UT-DAILY-04: thaiMonthKey = YYYYMM and thaiDayOfMonth = 1..31', () => {
    expect(thaiMonthKey(new Date('2026-11-26T05:00:00Z'))).toBe('202611')
    expect(thaiDayOfMonth(new Date('2026-11-26T05:00:00Z'))).toBe(26)
    expect(thaiDayOfMonth(new Date('2026-01-31T16:59:00Z'))).toBe(31)
    expect(thaiDayOfMonth(new Date('2026-01-31T17:00:00Z'))).toBe(1)
  })
  it('UT-DAILY-05: default argument uses current time', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-26T17:30:00Z'))
    expect(thaiDay()).toBe('2026-11-27')
    expect(thaiDayOfMonth()).toBe(27)
  })
})

describe('hash32', () => {
  it('UT-DAILY-10: deterministic unsigned 32-bit', () => {
    // Thai and emoji samples are written as escapes so the source and the test output stay English-only
    for (const s of ['', 'a', '202611:track-1', '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35', '\u{1F600}']) {
      const h = hash32(s)
      expect(h).toBe(hash32(s))
      expect(Number.isInteger(h) && h >= 0 && h <= 0xffffffff).toBe(true)
    }
  })
  it('UT-DAILY-11: pinned values — changing the hash silently reshuffles the daily vinyl for everyone', () => {
    expect([hash32(''), hash32('a'), hash32('202611:track-1')]).toMatchInlineSnapshot(`
      [
        2872998923,
        444641715,
        1152940101,
      ]
    `)
  })
  it('UT-DAILY-12: well-distributed (≈ balanced bit 0 over 2000 keys)', () => {
    let ones = 0
    for (let i = 0; i < 2000; i++) ones += hash32(`k${i}`) & 1
    expect(ones).toBeGreaterThan(850)
    expect(ones).toBeLessThan(1150)
  })
})

describe('monthlyShuffle', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}` }))
  const key = (x: { id: string }) => x.id

  it('UT-DAILY-20: is a permutation and does not mutate the input', () => {
    const copy = [...items]
    const out = monthlyShuffle('202611', items, key)
    expect(items).toEqual(copy)
    expect(out).not.toBe(items)
    expect(out.map(key).sort()).toEqual(items.map(key).sort())
  })
  it('UT-DAILY-21: same month → same order; input order does not matter', () => {
    const a = monthlyShuffle('202611', items, key).map(key)
    expect(monthlyShuffle('202611', [...items].reverse(), key).map(key)).toEqual(a)
  })
  it('UT-DAILY-22: different month → different order', () => {
    expect(monthlyShuffle('202611', items, key).map(key)).not.toEqual(monthlyShuffle('202612', items, key).map(key))
  })
  it('UT-DAILY-23: adding an item does not crash and keeps relative order of the others deterministic', () => {
    const a = monthlyShuffle('202611', items, key).map(key)
    const b = monthlyShuffle('202611', [...items, { id: 'new' }], key).map(key).filter((k) => k !== 'new')
    expect(b).toEqual(a)
  })
  it('UT-DAILY-24: empty / single item', () => {
    expect(monthlyShuffle('202611', [], key)).toEqual([])
    expect(monthlyShuffle('202611', [items[0]], key)).toEqual([items[0]])
  })
})

describe('pickItemForDay', () => {
  const items = Array.from({ length: 5 }, (_, i) => ({ id: `t${i}` }))
  const key = (x: { id: string }) => x.id

  it('UT-DAILY-30: empty list → null', () => expect(pickItemForDay('202611', 1, [], key)).toBeNull())
  it('UT-DAILY-31: day 1 is the first of the shuffled order', () => {
    expect(pickItemForDay('202611', 1, items, key)).toBe(monthlyShuffle('202611', items, key)[0])
  })
  it('UT-DAILY-32: walks the order day by day and wraps after n items', () => {
    const order = monthlyShuffle('202611', items, key)
    for (let d = 1; d <= 31; d++) expect(pickItemForDay('202611', d, items, key)).toBe(order[(d - 1) % 5])
    expect(pickItemForDay('202611', 6, items, key)).toBe(pickItemForDay('202611', 1, items, key))
  })
  it('UT-DAILY-33: no repeats within the first n days', () => {
    const seen = new Set(Array.from({ length: 5 }, (_, i) => pickItemForDay('202611', i + 1, items, key)!.id))
    expect(seen.size).toBe(5)
  })
  it('UT-DAILY-34: every visitor gets the same pick (pure function of month/day/items)', () => {
    expect(pickItemForDay('202611', 17, items, key)).toBe(pickItemForDay('202611', 17, [...items].reverse(), key))
  })
})
