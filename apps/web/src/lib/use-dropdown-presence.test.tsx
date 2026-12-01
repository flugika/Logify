// apps/web/src/lib/use-dropdown-presence.test.tsx   P2   UT-DDP-01..
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDropdownPresence } from './use-dropdown-presence'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('useDropdownPresence', () => {
    it('UT-DDP-01 starts closed = not rendered; open = rendered and not closing', () => {
        expect(renderHook(() => useDropdownPresence(false)).result.current).toEqual({ render: false, closing: true })
        expect(renderHook(() => useDropdownPresence(true)).result.current).toEqual({ render: true, closing: false })
    })
    it('UT-DDP-02 closing keeps it rendered (closing=true) for 130 ms so the exit animation can play, then unmounts', () => {
        const { result, rerender } = renderHook(({ o }) => useDropdownPresence(o), { initialProps: { o: true } })
        rerender({ o: false })
        expect(result.current).toEqual({ render: true, closing: true })
        act(() => { vi.advanceTimersByTime(129) }); expect(result.current.render).toBe(true)
        act(() => { vi.advanceTimersByTime(1) }); expect(result.current).toEqual({ render: false, closing: true })
    })
    it('UT-DDP-03 a custom delay is honoured', () => {
        const { result, rerender } = renderHook(({ o }) => useDropdownPresence(o, 300), { initialProps: { o: true } })
        rerender({ o: false }); act(() => { vi.advanceTimersByTime(299) }); expect(result.current.render).toBe(true)
        act(() => { vi.advanceTimersByTime(1) }); expect(result.current.render).toBe(false)
    })
    it('UT-DDP-04 re-opening during the exit animation cancels the unmount', () => {
        const { result, rerender } = renderHook(({ o }) => useDropdownPresence(o), { initialProps: { o: true } })
        rerender({ o: false }); act(() => { vi.advanceTimersByTime(60) })
        rerender({ o: true }); act(() => { vi.advanceTimersByTime(500) })
        expect(result.current).toEqual({ render: true, closing: false })
    })
    it('UT-DDP-05 opening mounts immediately (no delay)', () => {
        const { result, rerender } = renderHook(({ o }) => useDropdownPresence(o), { initialProps: { o: false } })
        rerender({ o: true }); expect(result.current.render).toBe(true)
    })
    it('UT-DDP-06 unmounting clears the pending timer', () => {
        const { rerender, unmount } = renderHook(({ o }) => useDropdownPresence(o), { initialProps: { o: true } })
        rerender({ o: false }); unmount()
        expect(vi.getTimerCount()).toBe(0)
    })
})
