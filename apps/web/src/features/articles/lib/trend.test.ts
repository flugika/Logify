// Place at apps/web/src/features/articles/lib/trend.test.ts
import { describe, it, expect } from 'vitest'
import { trendScore } from './trend'

const NOW = Date.parse('2026-11-25T09:00:00Z')
const hoursAgo = (h: number) => new Date(NOW - h * 3600e3).toISOString()
const art = (o: Partial<Record<string, unknown>> = {}) =>
    ({ published_at: hoursAgo(0), save_count: 0, like_count: 0, share_count: 0, reads_completed: 0, ...o }) as never

describe('trendScore', () => {
    it('UT-TREND-01 no engagement -> 0', () => { expect(trendScore(art(), NOW)).toBe(0) })
    it('UT-TREND-02 known value: saves 1, likes 1, shares 1, reads 1 at age 0h = 10 / 2^1.5', () => {
        expect(trendScore(art({ save_count: 1, like_count: 1, share_count: 1, reads_completed: 1 }), NOW)).toBeCloseTo(10 / Math.pow(2, 1.5), 6)
    })
    it('UT-TREND-03 weights: share > save > like > read', () => {
        const s = (k: string) => trendScore(art({ [k]: 1 }), NOW)
        expect(s('share_count')).toBeGreaterThan(s('save_count'))
        expect(s('save_count')).toBeGreaterThan(s('like_count'))
        expect(s('like_count')).toBeGreaterThan(s('reads_completed'))
    })
    it('UT-TREND-04 same engagement scores lower as the article gets older', () => {
        const at = (h: number) => trendScore(art({ published_at: hoursAgo(h), like_count: 10 }), NOW)
        expect(at(1)).toBeGreaterThan(at(24))
        expect(at(24)).toBeGreaterThan(at(24 * 7))
        expect(at(24 * 7)).toBeGreaterThan(0)
    })
    it('UT-TREND-05 more engagement at equal age scores higher', () => {
        expect(trendScore(art({ like_count: 5 }), NOW)).toBeGreaterThan(trendScore(art({ like_count: 4 }), NOW))
    })
    it('UT-TREND-06 is deterministic for a fixed clock', () => {
        const a = art({ like_count: 3, published_at: hoursAgo(5) })
        expect(trendScore(a, NOW)).toBe(trendScore(a, NOW))
    })
    it.fails('UT-TREND-07 (F-28) published_at in the future (clock skew) must not yield NaN', () => {
        expect(Number.isFinite(trendScore(art({ published_at: hoursAgo(-3), like_count: 1 }), NOW))).toBe(true)
    })
    it.fails('UT-TREND-08 (F-28) invalid published_at must not yield NaN', () => {
        expect(Number.isFinite(trendScore(art({ published_at: 'not a date', like_count: 1 }), NOW))).toBe(true)
    })
    it.fails('UT-TREND-09 (F-28) a missing counter is treated as 0, not NaN', () => {
        expect(Number.isFinite(trendScore(art({ reads_completed: undefined, like_count: 1 }), NOW))).toBe(true)
    })
})