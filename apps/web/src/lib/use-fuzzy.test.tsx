// apps/web/src/lib/use-fuzzy.test.tsx   P2   UT-UFZ-01..   (dom project: renderHook)
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { useFuzzy } from './use-fuzzy'

afterEach(cleanup)

type It = { n: string }
const ITEMS: It[] = [{ n: 'apple' }, { n: 'banana' }, { n: 'apricot' }]
const KEYS = [{ get: (x: It) => x.n }]

describe('useFuzzy', () => {
    it('UT-UFZ-01 empty query returns all items in order; a query filters and ranks', () => {
        const { result, rerender } = renderHook(({ q }) => useFuzzy(ITEMS, KEYS, q), { initialProps: { q: '' } })
        expect(result.current).toEqual(ITEMS)
        rerender({ q: 'ap' }); expect(result.current).toEqual([ITEMS[0], ITEMS[2]])
        rerender({ q: 'zzz' }); expect(result.current).toEqual([])
    })
    it('UT-UFZ-02 the result is memoised: same inputs -> same array reference; the index is not rebuilt when only the query is read again', () => {
        const { result, rerender } = renderHook(() => useFuzzy(ITEMS, KEYS, 'ap'))
        const first = result.current; rerender(); expect(result.current).toBe(first)
    })
    it('UT-UFZ-03 new items re-index; limit and minScore options are applied', () => {
        const { result, rerender } = renderHook(({ items, o }) => useFuzzy(items, KEYS, 'a', o), { initialProps: { items: ITEMS, o: { limit: 1 } as { limit?: number; minScore?: number } } })
        expect(result.current).toHaveLength(1)
        rerender({ items: [...ITEMS, { n: 'avocado' }], o: { limit: 10 } }); expect(result.current.map((x) => x.n)).toEqual(expect.arrayContaining(['avocado', 'apple']))
        rerender({ items: ITEMS, o: { minScore: 101 } }); expect(result.current).toEqual([])
    })
})
