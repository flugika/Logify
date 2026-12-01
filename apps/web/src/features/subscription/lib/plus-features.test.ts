import { describe, expect, it } from 'vitest'
import { FEATURES, isFeatureKey } from '@/lib/entitlements/catalog'
import { FEATURE_GROUPS, FEATURE_ICON, HIGHLIGHTS } from './plus-features'

const ALL = Object.keys(FEATURES)
// ฟีเจอร์ที่ตั้งใจไม่โชว์ในตารางเทียบแพ็กเกจ (มีไอคอนแต่ไม่อยู่ในกลุ่ม)
const NOT_IN_COMPARISON = ['notify.digest_stats']

describe('plus-features registry vs catalog', () => {
  it('UT-PLF-01: FEATURE_ICON has exactly one icon per catalog key', () => {
    expect(Object.keys(FEATURE_ICON).sort()).toEqual([...ALL].sort())
  })

  it('UT-PLF-02: every group key is a real catalog key', () => {
    for (const g of FEATURE_GROUPS) for (const k of g.keys) expect(isFeatureKey(k), k).toBe(true)
  })

  it('UT-PLF-03: no feature appears in two groups', () => {
    const all = FEATURE_GROUPS.flatMap((g) => g.keys)
    expect(new Set(all).size).toBe(all.length)
  })

  it('UT-PLF-04: every catalog feature is grouped unless explicitly exempt', () => {
    const grouped = new Set<string>(FEATURE_GROUPS.flatMap((g) => g.keys))
    const missing = ALL.filter((k) => !grouped.has(k) && !NOT_IN_COMPARISON.includes(k))
    expect(missing).toEqual([])
  })

  it('UT-PLF-05: group ids are unique and non-empty', () => {
    const ids = FEATURE_GROUPS.map((g) => g.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const g of FEATURE_GROUPS) expect(g.keys.length).toBeGreaterThan(0)
  })

  it('UT-PLF-06: highlights are valid, unique, and exactly three', () => {
    expect(HIGHLIGHTS).toHaveLength(3)
    expect(new Set(HIGHLIGHTS).size).toBe(3)
    for (const k of HIGHLIGHTS) expect(isFeatureKey(k)).toBe(true)
  })
})
