// apps/web/src/components/preferences/use-volume.test.tsx   P2   UT-VOL-01..
// The module keeps a snapshot cache, so every test loads a fresh copy.
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'logify:volume'
async function load() { vi.resetModules(); return (await import('./use-volume')).useVolume }

beforeEach(() => { localStorage.clear() })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('useVolume', () => {
    it('UT-VOL-01 defaults to 80 / unmuted when nothing is stored', async () => {
        const { result } = renderHook(await load())
        expect(result.current).toMatchObject({ vol: 80, muted: false })
    })
    it('UT-VOL-02 reads a stored value (rounded, clamped to 0..100)', async () => {
        localStorage.setItem(KEY, JSON.stringify({ vol: 33.6, muted: true }))
        expect(renderHook(await load()).result.current).toMatchObject({ vol: 34, muted: true })
        localStorage.setItem(KEY, JSON.stringify({ vol: 500, muted: false }))
        expect(renderHook(await load()).result.current.vol).toBe(100)
        localStorage.setItem(KEY, JSON.stringify({ vol: -5, muted: false }))
        expect(renderHook(await load()).result.current.vol).toBe(0)
    })
    it('UT-VOL-03 invalid stored data falls back: NaN volume -> 80; broken JSON -> default', async () => {
        localStorage.setItem(KEY, JSON.stringify({ vol: 'loud', muted: 1 }))
        expect(renderHook(await load()).result.current).toMatchObject({ vol: 80, muted: true })
        localStorage.setItem(KEY, '{not json')
        expect(renderHook(await load()).result.current).toMatchObject({ vol: 80, muted: false })
    })
    it('UT-VOL-04 setVol rounds and clamps, persists to localStorage; 0 also mutes', async () => {
        const { result } = renderHook(await load())
        act(() => result.current.setVol(41.4)); expect(result.current).toMatchObject({ vol: 41, muted: false })
        expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ vol: 41, muted: false })
        act(() => result.current.setVol(250)); expect(result.current.vol).toBe(100)
        act(() => result.current.setVol(-3)); expect(result.current).toMatchObject({ vol: 0, muted: true })
    })
    it('UT-VOL-05 toggleMute keeps the volume; unmuting at volume 0 restores 50 so the user hears something', async () => {
        const { result } = renderHook(await load())
        act(() => result.current.setVol(60)); act(() => result.current.toggleMute())
        expect(result.current).toMatchObject({ vol: 60, muted: true })
        act(() => result.current.toggleMute()); expect(result.current).toMatchObject({ vol: 60, muted: false })
        act(() => result.current.setVol(0)); expect(result.current.muted).toBe(true)
        act(() => result.current.toggleMute()); expect(result.current).toMatchObject({ vol: 50, muted: false })
    })
    it('UT-VOL-06 two components in the same tab stay in sync (custom event)', async () => {
        const useVolume = await load()
        const a = renderHook(useVolume); const b = renderHook(useVolume)
        act(() => a.result.current.setVol(12)); expect(b.result.current.vol).toBe(12)
    })
    it('UT-VOL-07 a change from another tab (storage event) is picked up', async () => {
        const { result } = renderHook(await load())
        act(() => { localStorage.setItem(KEY, JSON.stringify({ vol: 7, muted: false })); window.dispatchEvent(new StorageEvent('storage', { key: KEY })) })
        expect(result.current.vol).toBe(7)
    })
    // F-B9-01 (found while writing this test): write() sets the in-memory cache, but the next read() sees getItem() === null (nothing was stored)
    // and resets to the default, so with a throwing setItem (Safari private mode / quota) the slider snaps back to 80. The code comment says it should keep the memory value.
    it.fails('UT-VOL-08 when localStorage.setItem throws the in-memory value still works', async () => {
        const useVolume = await load()
        const { result } = renderHook(useVolume)
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
        act(() => result.current.setVol(20)); expect(result.current.vol).toBe(20)
    })
    it('UT-VOL-09 listeners are removed on unmount', async () => {
        const add = vi.spyOn(window, 'addEventListener'); const rm = vi.spyOn(window, 'removeEventListener')
        const { unmount } = renderHook(await load()); unmount()
        for (const ev of ['logify:volume-change', 'storage']) {
            expect(add.mock.calls.some((c) => c[0] === ev)).toBe(true); expect(rm.mock.calls.some((c) => c[0] === ev)).toBe(true)
        }
    })
})
