// apps/web/src/features/music/lib/yt-api.test.tsx   P2   UT-YTA-01..
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type W = Window & { YT?: unknown; onYouTubeIframeAPIReady?: () => void }
const w = window as W
const scripts = () => [...document.head.querySelectorAll('script')].filter((s) => s.src.includes('youtube.com/iframe_api'))
async function load() { vi.resetModules(); return (await import('./yt-api')).loadYT }

beforeEach(() => { delete w.YT; delete w.onYouTubeIframeAPIReady; scripts().forEach((s) => s.remove()) })
afterEach(() => { delete w.YT; delete w.onYouTubeIframeAPIReady; scripts().forEach((s) => s.remove()) })

describe('loadYT', () => {
    it('UT-YTA-01 YT already on the page: resolves with it and does not inject a script', async () => {
        const YT = { Player: class { } }; w.YT = YT
        expect(await (await load())()).toBe(YT); expect(scripts()).toHaveLength(0)
    })
    it('UT-YTA-02 otherwise injects the iframe_api script once and resolves when YouTube calls onYouTubeIframeAPIReady', async () => {
        const p = (await load())()
        expect(scripts()).toHaveLength(1); expect(scripts()[0].src).toBe('https://www.youtube.com/iframe_api')
        const YT = { Player: class { } }; w.YT = YT; w.onYouTubeIframeAPIReady!()
        expect(await p).toBe(YT)
    })
    it('UT-YTA-03 the promise is shared: many callers, one script, same result', async () => {
        const loadYT = await load(); const [a, b] = [loadYT(), loadYT()]
        expect(a).toBe(b); expect(scripts()).toHaveLength(1)
        const YT = { Player: class { } }; w.YT = YT; w.onYouTubeIframeAPIReady!(); expect(await a).toBe(YT)
        expect(loadYT()).toBe(a)
    })
    it('UT-YTA-04 an existing onYouTubeIframeAPIReady callback (another player on the page) is still called', async () => {
        const prev = vi.fn(); w.onYouTubeIframeAPIReady = prev
        const p = (await load())(); w.YT = { Player: class { } }; w.onYouTubeIframeAPIReady!(); await p
        expect(prev).toHaveBeenCalledTimes(1)
    })
})
