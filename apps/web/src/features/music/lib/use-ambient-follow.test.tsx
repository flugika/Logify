// apps/web/src/features/music/lib/use-ambient-follow.test.tsx   P3   UT-AMB-01..
import { cleanup, renderHook } from '@testing-library/react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_TOKENS } from '@/lib/palette'
import { useAmbientFollow } from './use-ambient-follow'

const root = document.documentElement
const prop = (n: string) => root.style.getPropertyValue(n)
const reduced = (on: boolean) => vi.spyOn(window, 'matchMedia').mockImplementation(((q: string) => ({ matches: on && q.includes('reduce'), media: q, addEventListener() { }, removeEventListener() { } })) as never)

beforeEach(() => {
    vi.useFakeTimers()
    // jsdom does not resolve custom properties in getComputedStyle: serve the palette ourselves
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ getPropertyValue: (n: string) => ` ${COLOR_TOKENS.findIndex((t) => `--c-${t}` === n)} 0 0 ` } as never)
    reduced(false)
})
afterEach(() => { cleanup(); vi.useRealTimers(); root.style.removeProperty('--ambient-color'); root.style.removeProperty('--ambient-color-2') })

describe('useAmbientFollow', () => {
    it('UT-AMB-01 inactive: touches nothing', () => {
        renderHook(() => useAmbientFollow(() => 0.5, false)); expect(prop('--ambient-color')).toBe(''); expect(vi.getTimerCount()).toBe(0)
    })
    it('UT-AMB-02 progress maps to a palette colour (6 equal slices); the second glow is two tokens ahead (wraps)', () => {
        const cases: [number, number][] = [[0, 0], [0.16, 0], [0.17, 1], [0.5, 3], [0.99, 5], [1, 5]]
        for (const [p, k] of cases) {
            root.style.removeProperty('--ambient-color')
            const { unmount } = renderHook(() => useAmbientFollow(() => p, true))
            expect(prop('--ambient-color'), `p=${p}`).toBe(`rgb(${k} 0 0)`)
            expect(prop('--ambient-color-2'), `p=${p}`).toBe(`rgb(${(k + 2) % 6} 0 0)`)
            unmount()
        }
    })
    it('UT-AMB-03 out-of-range / NaN progress is clamped (NaN -> 0)', () => {
        renderHook(() => useAmbientFollow(() => 7, true)); expect(prop('--ambient-color')).toBe('rgb(5 0 0)')
        cleanup(); renderHook(() => useAmbientFollow(() => -3, true)); expect(prop('--ambient-color')).toBe('rgb(0 0 0)')
        cleanup(); renderHook(() => useAmbientFollow(() => NaN, true)); expect(prop('--ambient-color')).toBe('rgb(0 0 0)')
    })
    it('UT-AMB-04 re-checks every 400 ms and follows the song', () => {
        let p = 0; renderHook(() => useAmbientFollow(() => p, true))
        expect(prop('--ambient-color')).toBe('rgb(0 0 0)')
        p = 0.5; act(() => { vi.advanceTimersByTime(399) }); expect(prop('--ambient-color')).toBe('rgb(0 0 0)')
        act(() => { vi.advanceTimersByTime(1) }); expect(prop('--ambient-color')).toBe('rgb(3 0 0)')
    })
    it('UT-AMB-05 only writes the CSS variables when the slice changes', () => {
        const set = vi.spyOn(root.style, 'setProperty'); let p = 0.1
        renderHook(() => useAmbientFollow(() => p, true)); const n = set.mock.calls.length
        p = 0.12; act(() => { vi.advanceTimersByTime(1200) }); expect(set.mock.calls.length).toBe(n)
    })
    it('UT-AMB-06 prefers-reduced-motion: no colour changes at all', () => {
        reduced(true); renderHook(() => useAmbientFollow(() => 0.5, true))
        expect(prop('--ambient-color')).toBe(''); expect(vi.getTimerCount()).toBe(0)
    })
    it('UT-AMB-07 stopping (inactive or unmount) clears the timer and removes both variables', () => {
        const { rerender, unmount } = renderHook(({ a }) => useAmbientFollow(() => 0.5, a), { initialProps: { a: true } })
        expect(prop('--ambient-color')).not.toBe(''); rerender({ a: false })
        expect(prop('--ambient-color')).toBe(''); expect(prop('--ambient-color-2')).toBe(''); expect(vi.getTimerCount()).toBe(0)
        rerender({ a: true }); unmount(); expect(prop('--ambient-color')).toBe('')
    })
})
