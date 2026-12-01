// apps/web/src/features/music/lib/use-youtube-clip.test.tsx   P1   UT-YTC-01..   (dom project; YouTube IFrame API + volume store are the boundary)
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useYouTubeClip } from './use-youtube-clip'
import { loadYT } from '@/features/music/lib/yt-api'

const vol = vi.hoisted(() => ({ v: { vol: 60, muted: false } }))
vi.mock('@/features/music/lib/yt-api', () => ({ loadYT: vi.fn() }))
vi.mock('@/components/preferences/use-volume', () => ({ useVolume: () => vol.v }))

/* eslint-disable @typescript-eslint/no-explicit-any */
let players: FakePlayer[]
class FakePlayer {
    el: HTMLElement; cfg: any; duration = 200
    setVolume = vi.fn(); mute = vi.fn(); unMute = vi.fn(); playVideo = vi.fn(); pauseVideo = vi.fn(); seekTo = vi.fn(); destroy = vi.fn()
    getCurrentTime = vi.fn(() => 0); getDuration = vi.fn(() => this.duration)
    constructor(el: HTMLElement, cfg: any) { this.el = el; this.cfg = cfg; players.push(this) }
}
const YT = { Player: FakePlayer, PlayerState: { PLAYING: 1, ENDED: 0 } }
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

type P = { enabled: boolean; videoId?: string; fallbackMs?: number; errorText?: string }
async function setup(p: P = { enabled: true }) {
    const host = document.createElement('div')
    const r = renderHook((x: P) => useYouTubeClip({ videoId: 'v1', ...x } as any), { initialProps: { ...p, enabled: false } as P })
    ;(r.result.current.hostRef as { current: HTMLDivElement | null }).current = host
    if (p.enabled) { r.rerender(p); await flush() }
    return { ...r, host }
}
const ready = (i = 0) => act(() => players[i].cfg.events.onReady({ target: players[i] }))
const state = (data: number, i = 0) => act(() => players[i].cfg.events.onStateChange({ data, target: players[i] }))

beforeEach(() => { players = []; vol.v = { vol: 60, muted: false }; vi.mocked(loadYT).mockResolvedValue(YT) })
afterEach(() => { cleanup() })

describe('useYouTubeClip', () => {
    it('UT-YTC-01 lazy: nothing is loaded while enabled is false', async () => {
        const { result } = await setup({ enabled: false }); expect(loadYT).not.toHaveBeenCalled(); expect(result.current).toMatchObject({ ready: false, playing: false, error: undefined })
    })
    it('UT-YTC-02 enabled: creates a player for the video inside the host with the minimal YouTube chrome', async () => {
        const { host } = await setup()
        expect(players).toHaveLength(1); expect(players[0].cfg.videoId).toBe('v1'); expect(host.contains(players[0].el)).toBe(true)
        expect(players[0].cfg.playerVars).toMatchObject({ autoplay: 1, controls: 0, disablekb: 1, modestbranding: 1, playsinline: 1, rel: 0, iv_load_policy: 3, fs: 0, origin: window.location.origin })
    })
    it('UT-YTC-03 onReady: ready = true, duration is read from the player in ms, volume is applied', async () => {
        const { result } = await setup(); await ready()
        expect(result.current.ready).toBe(true); expect(result.current.duration()).toBe(200_000)
        expect(players[0].setVolume).toHaveBeenCalledWith(60); expect(players[0].unMute).toHaveBeenCalled()
    })
    it('UT-YTC-04 muted store -> mute(); volume changes are pushed to the player', async () => {
        vol.v = { vol: 30, muted: true }; const { rerender } = await setup(); await ready()
        expect(players[0].setVolume).toHaveBeenCalledWith(30); expect(players[0].mute).toHaveBeenCalled()
        vol.v = { vol: 90, muted: false }; rerender({ enabled: true }); expect(players[0].setVolume).toHaveBeenLastCalledWith(90); expect(players[0].unMute).toHaveBeenCalled()
    })
    it('UT-YTC-05 playing follows PLAYING (1) only; ENDED rewinds to 0 and pauses so YouTube does not show its end screen', async () => {
        const { result } = await setup(); await ready()
        state(1); expect(result.current.playing).toBe(true); state(2); expect(result.current.playing).toBe(false)
        state(1); state(0); expect(result.current.playing).toBe(false)
        expect(players[0].seekTo).toHaveBeenCalledWith(0, true); expect(players[0].pauseVideo).toHaveBeenCalled()
    })
    it('UT-YTC-06 ENDED on a destroyed player does not throw', async () => {
        await setup(); await ready(); players[0].seekTo.mockImplementation(() => { throw new Error('destroyed') })
        expect(() => state(0)).not.toThrow()
    })
    it('UT-YTC-07 player error -> error text (default "Unavailable" or the custom one), not playing', async () => {
        const a = await setup(); await ready(); state(1); act(() => players[0].cfg.events.onError()); expect(a.result.current).toMatchObject({ error: 'Unavailable', playing: false })
        cleanup(); players = []
        const b = await setup({ enabled: true, errorText: 'ไม่พร้อมใช้งาน' }); act(() => players[0].cfg.events.onError()); expect(b.result.current.error).toBe('ไม่พร้อมใช้งาน')
    })
    it('UT-YTC-08 the YouTube API failing to load -> error text', async () => {
        vi.mocked(loadYT).mockRejectedValue(new Error('blocked')); const { result } = await setup(); expect(result.current.error).toBe('Unavailable')
    })
    it('UT-YTC-09 progress = current time / duration; 0 before ready; 0 when the player throws', async () => {
        const { result } = await setup(); expect(result.current.progress()).toBe(0)
        await ready(); players[0].getCurrentTime.mockReturnValue(50); expect(result.current.progress()).toBe(0.25)
        players[0].getCurrentTime.mockImplementation(() => { throw new Error('x') }); expect(result.current.progress()).toBe(0)
    })
    it('UT-YTC-10 slow duration: if YouTube reports 0 on ready, progress() reads it later; until then fallbackMs is used', async () => {
        const { result } = await setup({ enabled: true, fallbackMs: 100_000 }); players[0].duration = 0; await ready()
        expect(result.current.duration()).toBe(100_000); players[0].getCurrentTime.mockReturnValue(25); expect(result.current.progress()).toBe(0.25)
        players[0].duration = 50; players[0].getCurrentTime.mockReturnValue(25); players[0].getDuration.mockReturnValue(50)
        const { result: r2 } = await setup({ enabled: true }); players[1].duration = 0; await ready(1); expect(r2.current.duration()).toBe(0)
        players[1].getDuration.mockReturnValue(80); players[1].getCurrentTime.mockReturnValue(40); expect(r2.current.progress()).toBe(0.5); expect(r2.current.duration()).toBe(80_000)
    })
    it('UT-YTC-11 controls: play / pause / toggle (by playing state) / seekMs (s) / seekFraction (of duration) / playFrom', async () => {
        const { result } = await setup(); await ready()
        act(() => result.current.play()); expect(players[0].playVideo).toHaveBeenCalledTimes(1)
        act(() => result.current.pause()); expect(players[0].pauseVideo).toHaveBeenCalledTimes(1)
        act(() => result.current.toggle()); expect(players[0].playVideo).toHaveBeenCalledTimes(2)
        state(1); act(() => result.current.toggle()); expect(players[0].pauseVideo).toHaveBeenCalledTimes(2)
        act(() => result.current.seekMs(12_500)); expect(players[0].seekTo).toHaveBeenLastCalledWith(12.5, true)
        act(() => result.current.seekFraction(0.5)); expect(players[0].seekTo).toHaveBeenLastCalledWith(100, true)
        players[0].playVideo.mockClear(); act(() => result.current.playFrom(30_000)); expect(players[0].seekTo).toHaveBeenLastCalledWith(30, true); expect(players[0].playVideo).toHaveBeenCalled()
    })
    it('UT-YTC-12 controls before the player exists are harmless no-ops', async () => {
        const { result } = await setup({ enabled: false })
        expect(() => { result.current.play(); result.current.pause(); result.current.toggle(); result.current.seekMs(1); result.current.playFrom(1) }).not.toThrow()
    })
    it('UT-YTC-13 disabling (or unmount) destroys the player, empties the host and resets ready / playing / error', async () => {
        const { result, rerender, host } = await setup(); await ready(); state(1)
        rerender({ enabled: false }); expect(players[0].destroy).toHaveBeenCalled(); expect(host.innerHTML).toBe('')
        expect(result.current).toMatchObject({ ready: false, playing: false, error: undefined })
    })
    it('UT-YTC-14 a different video rebuilds the player', async () => {
        const { rerender } = await setup(); rerender({ enabled: true, videoId: 'v2' }); await flush()
        expect(players).toHaveLength(2); expect(players[0].destroy).toHaveBeenCalled(); expect(players[1].cfg.videoId).toBe('v2')
    })
    it('UT-YTC-15 turning off before the API finished loading creates no player', async () => {
        let resolve!: (v: unknown) => void; vi.mocked(loadYT).mockReturnValue(new Promise((r) => { resolve = r }))
        const { rerender } = await setup(); rerender({ enabled: false }); await act(async () => { resolve(YT); await Promise.resolve() }); expect(players).toHaveLength(0)
    })
    it('UT-YTC-16 enabling without a host element does nothing', async () => {
        const r = renderHook(() => useYouTubeClip({ videoId: 'v', enabled: true })); await flush(); expect(loadYT).not.toHaveBeenCalled(); expect(r.result.current.ready).toBe(false)
    })
})
