// apps/web/src/components/ui/search/use-url-query.test.tsx   P2   UT-UQ-01..
import { act, cleanup, renderHook } from '@testing-library/react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUrlQuery } from './use-url-query'

const replace = vi.fn()
const setUrl = (qs = '', path = '/search') => {
    vi.mocked(useRouter).mockReturnValue({ replace } as never)
    vi.mocked(usePathname).mockReturnValue(path)
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams(qs) as never)
}
const hook = (o: Partial<Parameters<typeof useUrlQuery>[0]> = {}) => renderHook((p: { initial: string }) => useUrlQuery({ initial: p.initial, ...o }), { initialProps: { initial: '' } })

beforeEach(() => { vi.useFakeTimers(); replace.mockReset(); setUrl() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('useUrlQuery', () => {
    it('UT-UQ-01 starts with the server-provided value', () => {
        const { result } = renderHook(() => useUrlQuery({ initial: 'abc' })); expect(result.current.value).toBe('abc')
    })
    it('UT-UQ-02 typing updates the field at once but the URL only after 350 ms of silence (debounced), without scrolling', () => {
        const { result } = hook()
        act(() => result.current.onChange('h')); act(() => { vi.advanceTimersByTime(200) }); act(() => result.current.onChange('hi'))
        expect(result.current.value).toBe('hi'); expect(replace).not.toHaveBeenCalled()
        act(() => { vi.advanceTimersByTime(349) }); expect(replace).not.toHaveBeenCalled()
        act(() => { vi.advanceTimersByTime(1) })
        expect(replace).toHaveBeenCalledTimes(1); expect(replace).toHaveBeenCalledWith('/search?q=hi', { scroll: false })
    })
    it('UT-UQ-03 the debounce time, param name and path are configurable; other params are kept', () => {
        setUrl('tab=new&q=old', '/music')
        const { result } = hook({ param: 'term', debounceMs: 50 })
        act(() => result.current.onChange('x')); act(() => { vi.advanceTimersByTime(50) })
        expect(replace).toHaveBeenCalledWith('/music?tab=new&q=old&term=x', { scroll: false })
    })
    it('UT-UQ-04 changing the query resets the page param (default "page"; custom list supported)', () => {
        setUrl('page=3&q=a')
        const a = hook(); act(() => a.result.current.onChange('b')); act(() => { vi.advanceTimersByTime(350) })
        expect(replace).toHaveBeenLastCalledWith('/search?q=b', { scroll: false })
        setUrl('p=2&cursor=z&q=a')
        const b = hook({ resetParams: ['p', 'cursor'] }); act(() => b.result.current.onChange('b')); act(() => { vi.advanceTimersByTime(350) })
        expect(replace).toHaveBeenLastCalledWith('/search?q=b', { scroll: false })
    })
    it('UT-UQ-05 the value is trimmed; an empty value removes the param and uses the bare path', () => {
        setUrl('q=old')
        const { result } = hook(); act(() => result.current.onChange('  new  ')); act(() => { vi.advanceTimersByTime(350) })
        expect(replace).toHaveBeenLastCalledWith('/search?q=new', { scroll: false })
        act(() => result.current.onChange('   ')); act(() => { vi.advanceTimersByTime(350) })
        expect(replace).toHaveBeenLastCalledWith('/search', { scroll: false })
    })
    it('UT-UQ-06 no navigation when the URL already holds that value', () => {
        setUrl('q=same')
        const { result } = hook(); act(() => result.current.onChange('same ')); act(() => { vi.advanceTimersByTime(350) })
        expect(replace).not.toHaveBeenCalled()
    })
    it('UT-UQ-07 submit navigates immediately and cancels the pending debounce', () => {
        const { result } = hook(); act(() => result.current.onChange('go')); act(() => result.current.submit())
        expect(replace).toHaveBeenCalledTimes(1); act(() => { vi.advanceTimersByTime(1000) }); expect(replace).toHaveBeenCalledTimes(1)
    })
    it('UT-UQ-08 clear empties the field, navigates without the param and focuses the input', () => {
        setUrl('q=abc&page=2')
        const { result } = hook(); const input = document.createElement('input'); document.body.appendChild(input)
        ;(result.current.inputRef as { current: HTMLInputElement | null }).current = input
        act(() => result.current.onChange('abc')); act(() => result.current.clear())
        expect(result.current.value).toBe(''); expect(replace).toHaveBeenLastCalledWith('/search', { scroll: false }); expect(document.activeElement).toBe(input)
        input.remove()
    })
    it('UT-UQ-09 when the URL value changes elsewhere the field follows, unless the input has focus (do not fight the typing user)', () => {
        const { result, rerender } = hook()
        const input = document.createElement('input'); document.body.appendChild(input)
        ;(result.current.inputRef as { current: HTMLInputElement | null }).current = input
        rerender({ initial: 'from-link' }); expect(result.current.value).toBe('from-link')
        input.focus(); rerender({ initial: 'other' }); expect(result.current.value).toBe('from-link')
        input.blur(); rerender({ initial: 'again' }); expect(result.current.value).toBe('again')
        input.remove()
    })
    it('UT-UQ-10 unmounting cancels a pending navigation', () => {
        const { result, unmount } = hook(); act(() => result.current.onChange('late')); unmount(); act(() => { vi.advanceTimersByTime(1000) })
        expect(replace).not.toHaveBeenCalled()
    })
})
