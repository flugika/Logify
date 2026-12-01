// apps/web/src/features/reading/lib/insights.test.ts   P1   IT-INS-01..14   (pure functions)
import { describe, expect, it } from 'vitest'
import type { AffinityRow } from '../types'
import { nameOf, pct, shifts, topBy } from './insights'

const r = (slug: string, long: number, recent: number): AffinityRow => ({ slug, token: 't', name_th: `th-${slug}`, name_en: `en-${slug}`, long, recent })

describe('pct / nameOf', () => {
    it.each([[0, 0], [1, 100], [0.5, 50], [0.126, 13], [0.004, 0], [0.005, 1]])('IT-INS-01 pct(%s) = %s', (x, want) => expect(pct(x)).toBe(want))
    it('IT-INS-02 pct is Math.round(x*100): float noise at .5 boundaries is visible (0.285 -> 28, 0.145 -> 14)', () => {
        expect(pct(0.285)).toBe(28); expect(pct(0.145)).toBe(14)
    })
    it('IT-INS-03 nameOf: th for th, English for every other locale', () => {
        expect(nameOf(r('a', 0, 0), 'th')).toBe('th-a')
        for (const l of ['en', 'fr', '', 'TH']) expect(nameOf(r('a', 0, 0), l)).toBe('en-a')
    })
})

describe('topBy', () => {
    const rows = [r('a', 0.1, 0.5), r('b', 0.4, 0), r('c', 0.3, 0.2), r('d', 0, 0.9)]
    it('IT-INS-04 sorts by the key descending, drops zero/negative, takes n', () => {
        expect(topBy(rows, 'long', 2).map((x) => x.slug)).toEqual(['b', 'c'])
        expect(topBy(rows, 'recent', 10).map((x) => x.slug)).toEqual(['d', 'a', 'c'])
    })
    it('IT-INS-05 does not mutate the input; n=0 and empty input are fine', () => {
        const copy = [...rows]; topBy(rows, 'long', 3)
        expect(rows).toEqual(copy)
        expect(topBy(rows, 'long', 0)).toEqual([]); expect(topBy([], 'recent', 3)).toEqual([])
    })
    it('IT-INS-06 negative or NaN values are treated as "no mass"', () => {
        expect(topBy([r('x', -1, 0), r('y', Number.NaN, 0)], 'long', 3)).toEqual([])
    })
})

describe('shifts', () => {
    it('IT-INS-07 not enough recent reading (< 2 mass) -> nothing rising or fading (a long break must not read as "everything fell")', () => {
        const rows = [r('a', 0.8, 0), r('b', 0, 0.9)]
        expect(shifts(rows, 1.99)).toEqual({ rising: [], fading: [] })
        expect(shifts(rows, 2).rising.map((x) => x.slug)).toEqual(['b'])
    })
    it('IT-INS-08 rising = recent - long >= 8 points sorted by the biggest rise; fading by the biggest fall; limit n (default 3)', () => {
        const rows = [r('up1', 0.1, 0.5), r('up2', 0.1, 0.3), r('up3', 0.1, 0.25), r('up4', 0.1, 0.2), r('dn1', 0.6, 0.1), r('dn2', 0.4, 0.2), r('flat', 0.3, 0.35)]
        const s = shifts(rows, 5)
        expect(s.rising.map((x) => x.slug)).toEqual(['up1', 'up2', 'up3'])
        expect(s.fading.map((x) => x.slug)).toEqual(['dn1', 'dn2'])
        expect(shifts(rows, 5, { n: 1 }).rising.map((x) => x.slug)).toEqual(['up1'])
    })
    it('IT-INS-09 options override the thresholds', () => {
        const rows = [r('a', 0.1, 0.15)]
        expect(shifts(rows, 5).rising).toEqual([])
        expect(shifts(rows, 5, { minDelta: 0.04 }).rising).toHaveLength(1)
        expect(shifts(rows, 1, { minRecentMass: 1, minDelta: 0.04 }).rising).toHaveLength(1)
    })
    it('IT-INS-10 a row cannot be both rising and fading; empty input -> empty lists', () => {
        const s = shifts([r('a', 0.5, 0.1), r('b', 0.1, 0.5)], 5)
        expect(s.rising.map((x) => x.slug)).toEqual(['b']); expect(s.fading.map((x) => x.slug)).toEqual(['a'])
        expect(shifts([], 5)).toEqual({ rising: [], fading: [] })
    })
    it('IT-INS-11 does not mutate the input order', () => {
        const rows = [r('a', 0.1, 0.5), r('b', 0.1, 0.9)]; const copy = [...rows]
        shifts(rows, 5); expect(rows).toEqual(copy)
    })
    // F-B6-07: float subtraction makes an exact 8-point difference (0.58 - 0.5 = 0.07999999999999996) miss the >= 0.08 test
    it.fails('IT-INS-12 an exactly 8-point rise counts as rising', () => {
        expect(shifts([r('a', 0.5, 0.58)], 5).rising).toHaveLength(1)
    })
    it.fails('IT-INS-13 an exactly 8-point fall counts as fading', () => {
        expect(shifts([r('a', 0.6, 0.52)], 5).fading).toHaveLength(1)
    })
    it.fails('IT-INS-14 NaN recent mass is "not enough data", not "enough"', () => {
        expect(shifts([r('a', 0.1, 0.9)], Number.NaN)).toEqual({ rising: [], fading: [] })
    })
})
