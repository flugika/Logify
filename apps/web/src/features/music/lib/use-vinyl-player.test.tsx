// apps/web/src/features/music/lib/use-vinyl-player.test.tsx   P1   UT-VPL-01..   (dom project; the YouTube IFrame API is the boundary)
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VinylTrack } from '@/lib/daily'
import { useVinylPlayer } from './use-vinyl-player'
import { loadYT } from './yt-api'

vi.mock('./yt-api', () => ({ loadYT: vi.fn() }))

/* eslint-disable @typescript-eslint/no-explicit-any */
let players: FakePlayer[]
class FakePlayer {
    el: HTMLElement; cfg: any
    setVolume = vi.fn(); mute = vi.fn(); unMute = vi.fn(); playVideo = vi.fn(); pauseVideo = vi.fn(); seekTo = vi.fn(); destroy = vi.fn()
    getCurrentTime = vi.fn(() => 0)
    constructor(el: HTMLElement, cfg: any) { this.el = el; this.cfg = cfg; players.push(this) }
}
const track = { videoId: 'vid1', startSec: 10, endSec: 40 } as unknown as VinylTrack
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })
const ev = (i = 0) => players[i].cfg.events

/** renders the hook with a real host element, requests playback (first click) and waits for the Player to be created */
async function open(o: { tr?: VinylTrack | null; vol?: number; muted?: boolean; autoplay?: boolean } = {}) {
    const host = document.createElement('div')
    const r = renderHook((p: { tr: VinylTrack | null; vol: number; muted: boolean }) => useVinylPlayer(p.tr, p.vol, p.muted, o.autoplay), {
        initialProps: { tr: o.tr === undefined ? track : o.tr, vol: o.vol ?? 70, muted: o.muted ?? false },
    })
    ;(r.result.current.hostRef as { current: HTMLDivElement | null }).current = host
    act(() => r.result.current.toggle()); await flush()
    return { ...r, host }
}
const ready = () => act(() => ev().onReady())

beforeEach(() => {
    players = []; vi.useFakeTimers()
    vi.mocked(loadYT).mockResolvedValue({ Player: FakePlayer })
    vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('useVinylPlayer: start up', () => {
    it('UT-VPL-01 idle until the first click: nothing is loaded; toggle without a track does nothing', async () => {
        const { result } = renderHook(() => useVinylPlayer(null, 50, false)); act(() => result.current.toggle()); await flush()
        expect(result.current).toMatchObject({ stage: 'idle', playing: false, requested: false }); expect(loadYT).not.toHaveBeenCalled()
    })
    it('UT-VPL-02 first click: requested + loading, a Player is created for this video with only the hook range (start/end) and no YouTube chrome', async () => {
        const { result, host } = await open()
        expect(result.current).toMatchObject({ requested: true, stage: 'loading' })
        expect(players).toHaveLength(1); expect(players[0].cfg.videoId).toBe('vid1'); expect(host.contains(players[0].el)).toBe(true)
        expect(players[0].cfg.playerVars).toMatchObject({ start: 10, end: 40, autoplay: 1, controls: 0, disablekb: 1, iv_load_policy: 3, playsinline: 1, rel: 0, modestbranding: 1, origin: window.location.origin })
    })
    it('UT-VPL-03 onReady: stage ready, volume applied (setVolume + unMute / mute), and playback starts because the user clicked', async () => {
        const { result } = await open({ vol: 70, muted: false }); await ready()
        expect(result.current.stage).toBe('ready'); expect(players[0].setVolume).toHaveBeenCalledWith(70); expect(players[0].unMute).toHaveBeenCalled(); expect(players[0].playVideo).toHaveBeenCalledTimes(1)
        cleanup(); players = []
        await open({ muted: true }); await ready(); expect(players[0].mute).toHaveBeenCalled()
    })
    it('UT-VPL-04 volume is clamped to 0..100 and follows later changes', async () => {
        const { rerender } = await open({ vol: 150 }); await ready(); expect(players[0].setVolume).toHaveBeenLastCalledWith(100)
        rerender({ tr: track, vol: 25, muted: false }); expect(players[0].setVolume).toHaveBeenLastCalledWith(25)
        rerender({ tr: track, vol: 25, muted: true }); expect(players[0].mute).toHaveBeenCalled()
    })
    it('UT-VPL-05 the YouTube API failing to load -> stage error (logged)', async () => {
        vi.mocked(loadYT).mockRejectedValue(new Error('blocked'))
        const { result } = await open(); expect(result.current.stage).toBe('error'); expect(console.error).toHaveBeenCalled()
    })
    it('UT-VPL-06 a player error -> stage error, not playing; the next click retries with a NEW player and destroys the old one', async () => {
        const { result } = await open(); await ready(); act(() => ev().onStateChange({ data: 1 }))
        act(() => ev().onError({ data: 150 })); expect(result.current).toMatchObject({ stage: 'error', playing: false })
        act(() => result.current.toggle()); await flush()
        expect(players).toHaveLength(2); expect(players[0].destroy).toHaveBeenCalled()
        act(() => players[1].cfg.events.onReady()); expect(result.current.stage).toBe('ready'); expect(players[1].playVideo).toHaveBeenCalled()
    })
})

describe('useVinylPlayer: playing', () => {
    it('UT-VPL-07 YouTube state changes drive "playing": 1 = playing, 2 = paused, 0 = ended', async () => {
        const { result } = await open(); await ready()
        act(() => ev().onStateChange({ data: 1 })); expect(result.current.playing).toBe(true)
        act(() => ev().onStateChange({ data: 2 })); expect(result.current.playing).toBe(false)
        act(() => ev().onStateChange({ data: 1 })); act(() => ev().onStateChange({ data: 0 })); expect(result.current.playing).toBe(false)
        act(() => ev().onStateChange({ data: 3 })); expect(result.current.playing).toBe(false)     // buffering changes nothing
    })
    it('UT-VPL-08 toggle: pause while playing; play while paused', async () => {
        const { result } = await open(); await ready(); act(() => ev().onStateChange({ data: 1 }))
        act(() => result.current.toggle()); expect(players[0].pauseVideo).toHaveBeenCalledTimes(1)
        act(() => ev().onStateChange({ data: 2 })); players[0].playVideo.mockClear(); act(() => result.current.toggle()); expect(players[0].playVideo).toHaveBeenCalledTimes(1); expect(players[0].seekTo).not.toHaveBeenCalled()
    })
    it('UT-VPL-09 after the hook ended, play starts again from the beginning of the hook (not the end)', async () => {
        const { result } = await open(); await ready(); act(() => ev().onStateChange({ data: 0 })); players[0].playVideo.mockClear()
        act(() => result.current.toggle()); expect(players[0].seekTo).toHaveBeenCalledWith(10, true); expect(players[0].playVideo).toHaveBeenCalled()
    })
    it('UT-VPL-10 clicking while the player is still loading only remembers the wish (it plays on ready)', async () => {
        const { result } = await open(); act(() => result.current.toggle()); expect(players[0].playVideo).not.toHaveBeenCalled(); await ready(); expect(players[0].playVideo).toHaveBeenCalledTimes(1)
    })
    it('UT-VPL-11 autoplay blocked by the browser: if it is still not playing after 800 ms, the first pointer / key gesture starts it once', async () => {
        await open({ autoplay: true }); await ready(); players[0].playVideo.mockClear()
        act(() => { vi.advanceTimersByTime(800) }); window.dispatchEvent(new Event('pointerdown')); expect(players[0].playVideo).toHaveBeenCalledTimes(1)
        window.dispatchEvent(new Event('keydown')); expect(players[0].playVideo).toHaveBeenCalledTimes(1)       // listeners removed
    })
    it('UT-VPL-12 if it does start within 800 ms no gesture listener is installed', async () => {
        await open(); await ready(); players[0].playVideo.mockClear(); act(() => ev().onStateChange({ data: 1 }))
        act(() => { vi.advanceTimersByTime(800) }); window.dispatchEvent(new Event('pointerdown')); expect(players[0].playVideo).not.toHaveBeenCalled()
    })
    it('UT-VPL-13 a throwing player call in toggle is caught and logged', async () => {
        const { result } = await open(); await ready(); players[0].playVideo.mockImplementation(() => { throw new Error('x') })
        expect(() => act(() => result.current.toggle())).not.toThrow(); expect(console.error).toHaveBeenCalled()
    })
})

describe('useVinylPlayer: position', () => {
    it('UT-VPL-14 fraction() = position inside the hook range, 0..1: 25 s of a 10..40 s hook = 0.5; clamped; 0 before ready or when the player throws', async () => {
        const { result } = await open(); expect(result.current.fraction()).toBe(0)
        await ready(); players[0].getCurrentTime.mockReturnValue(25); expect(result.current.fraction()).toBe(0.5)
        players[0].getCurrentTime.mockReturnValue(5); expect(result.current.fraction()).toBe(0)
        players[0].getCurrentTime.mockReturnValue(99); expect(result.current.fraction()).toBe(1)
        players[0].getCurrentTime.mockImplementation(() => { throw new Error('x') }); expect(result.current.fraction()).toBe(0)
    })
    it('UT-VPL-15 seekFraction jumps inside the range and plays (clamped 0..1); not ready = no-op', async () => {
        const { result } = await open(); act(() => result.current.seekFraction(0.5)); expect(players[0].seekTo).not.toHaveBeenCalled()
        await ready(); players[0].playVideo.mockClear()
        act(() => result.current.seekFraction(0.5)); expect(players[0].seekTo).toHaveBeenLastCalledWith(25, true); expect(players[0].playVideo).toHaveBeenCalled()
        act(() => result.current.seekFraction(5)); expect(players[0].seekTo).toHaveBeenLastCalledWith(40, true)
        act(() => result.current.seekFraction(-1)); expect(players[0].seekTo).toHaveBeenLastCalledWith(10, true)
    })
    it('UT-VPL-16 hook() goes back to the start of the hook; a zero-length range does not divide by zero', async () => {
        const { result } = await open(); await ready(); act(() => result.current.hook()); expect(players[0].seekTo).toHaveBeenLastCalledWith(10, true)
        cleanup(); players = []
        const flat = { videoId: 'v', startSec: 7, endSec: 7 } as unknown as VinylTrack
        const r = await open({ tr: flat }); await ready(); players[0].getCurrentTime.mockReturnValue(8); expect(r.result.current.fraction()).toBe(1)
    })
})

describe('useVinylPlayer: lifecycle', () => {
    it('UT-VPL-17 stop() resets to idle / not requested and destroys the player', async () => {
        const { result } = await open(); await ready(); act(() => ev().onStateChange({ data: 1 })); act(() => result.current.stop())
        expect(result.current).toMatchObject({ stage: 'idle', playing: false, requested: false }); expect(players[0].destroy).toHaveBeenCalled()
    })
    it('UT-VPL-18 unmount destroys the player, removes its mount node and the gesture listeners', async () => {
        const { host, unmount } = await open({ autoplay: true }); await ready(); act(() => { vi.advanceTimersByTime(800) }); unmount()
        expect(players[0].destroy).toHaveBeenCalled(); expect(host.children).toHaveLength(0)
        players[0].playVideo.mockClear(); window.dispatchEvent(new Event('pointerdown')); expect(players[0].playVideo).not.toHaveBeenCalled()
    })
    it('UT-VPL-19 a different track (video or range) rebuilds the player; a throwing destroy() is tolerated', async () => {
        const { rerender } = await open(); players[0].destroy.mockImplementation(() => { throw new Error('gone') })
        rerender({ tr: { videoId: 'vid2', startSec: 0, endSec: 30 } as unknown as VinylTrack, vol: 70, muted: false }); await flush()
        expect(players).toHaveLength(2); expect(players[1].cfg.videoId).toBe('vid2'); expect(players[1].cfg.playerVars).toMatchObject({ start: 0, end: 30 })
    })
    it('UT-VPL-20 events arriving after unmount are ignored (no state updates)', async () => {
        const { unmount } = await open(); const e = ev(); unmount()
        expect(() => { e.onReady(); e.onStateChange({ data: 1 }); e.onError({ data: 2 }) }).not.toThrow(); expect(players[0].playVideo).not.toHaveBeenCalled()
    })
    it('UT-VPL-21 warm() preloads the API and swallows a failure', async () => {
        const { result } = renderHook(() => useVinylPlayer(track, 50, false)); vi.mocked(loadYT).mockRejectedValue(new Error('x'))
        expect(() => act(() => result.current.warm())).not.toThrow(); await flush(); expect(loadYT).toHaveBeenCalled()
    })
})
