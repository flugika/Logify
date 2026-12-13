// apps/web/src/features/music/lib/youtube-meta.test.ts   P1   UT-YTM-01..   (server-only module; fetch is the boundary)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchYouTubeMeta } from './youtube-meta'

let fetchMock: ReturnType<typeof vi.fn>
const json = (body: unknown, ok = true) => ({ ok, json: async () => body })
const item = (o: Record<string, unknown> = {}) => ({
    snippet: { title: 'Song', channelTitle: 'Artist - Topic', thumbnails: { medium: { url: 'https://img/m.jpg' }, high: { url: 'https://img/h.jpg' }, default: { url: 'https://img/d.jpg' } } },
    contentDetails: { duration: 'PT3M5S' }, status: { embeddable: true }, ...o,
})
const withKey = () => vi.stubEnv('YOUTUBE_API_KEY', 'k123')
const noKey = () => vi.stubEnv('YOUTUBE_API_KEY', '')
const init = { cache: 'no-store', signal: expect.any(AbortSignal) }

beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('fetchYouTubeMeta: Data API (key present)', () => {
    beforeEach(withKey)
    it('UT-YTM-01 calls videos.list with part + id + key, never cached, with a timeout', async () => {
        fetchMock.mockResolvedValue(json({ items: [item()] }))
        await fetchYouTubeMeta('abc123')
        const [url, opts] = fetchMock.mock.calls[0]
        const u = new URL(String(url))
        expect(u.origin + u.pathname).toBe('https://www.googleapis.com/youtube/v3/videos')
        expect(Object.fromEntries(u.searchParams)).toEqual({ part: 'snippet,contentDetails,status', id: 'abc123', key: 'k123' })
        expect(opts).toEqual(init)
    })
    it('UT-YTM-02 maps title / artist (" - Topic" stripped) / thumbnail (medium first) / duration / embeddable', async () => {
        fetchMock.mockResolvedValue(json({ items: [item()] }))
        expect(await fetchYouTubeMeta('abc123')).toEqual({ video_id: 'abc123', title: 'Song', artist: 'Artist', thumb_url: 'https://img/m.jpg', duration_sec: 185, embeddable: true })
    })
    it.each([
        ['PT1H2M3S', 3723], ['PT45S', 45], ['PT10M', 600], ['PT2H', 7200], ['PT0S', 0], ['P1D', null], ['', null], ['garbage', null],
    ])('UT-YTM-03 ISO duration %j -> %j seconds', async (iso, want) => {
        fetchMock.mockResolvedValue(json({ items: [item({ contentDetails: { duration: iso } })] }))
        expect((await fetchYouTubeMeta('x'))!.duration_sec).toBe(want)
    })
    it('UT-YTM-04 missing contentDetails -> null duration; thumbnail falls back high -> default -> i.ytimg.com', async () => {
        const base = { snippet: { title: 't', channelTitle: 'c' } }
        fetchMock.mockResolvedValueOnce(json({ items: [{ ...base, snippet: { ...base.snippet, thumbnails: { high: { url: 'H' }, default: { url: 'D' } } } }] }))
        expect(await fetchYouTubeMeta('x')).toMatchObject({ duration_sec: null, thumb_url: 'H' })
        fetchMock.mockResolvedValueOnce(json({ items: [{ ...base, snippet: { ...base.snippet, thumbnails: { default: { url: 'D' } } } }] }))
        expect((await fetchYouTubeMeta('x'))!.thumb_url).toBe('D')
        fetchMock.mockResolvedValueOnce(json({ items: [base] }))
        expect((await fetchYouTubeMeta('vid1'))!.thumb_url).toBe('https://i.ytimg.com/vi/vid1/mqdefault.jpg')
    })
    it('UT-YTM-05 lengths are capped: title 200, artist 120; no channel -> artist null', async () => {
        fetchMock.mockResolvedValueOnce(json({ items: [item({ snippet: { title: 'T'.repeat(300), channelTitle: 'A'.repeat(300) } })] }))
        const r = (await fetchYouTubeMeta('x'))!
        expect(r.title).toHaveLength(200); expect(r.artist).toHaveLength(120)
        fetchMock.mockResolvedValueOnce(json({ items: [item({ snippet: { title: 't' } })] }))
        expect((await fetchYouTubeMeta('x'))!.artist).toBeNull()
    })
    it.each([[true], [false]])('UT-YTM-06 embeddable %s is passed through; missing status -> null', async (v) => {
        fetchMock.mockResolvedValueOnce(json({ items: [item({ status: { embeddable: v } })] }))
        expect((await fetchYouTubeMeta('x'))!.embeddable).toBe(v)
        fetchMock.mockResolvedValueOnce(json({ items: [item({ status: undefined })] }))
        expect((await fetchYouTubeMeta('x'))!.embeddable).toBeNull()
    })
    it('UT-YTM-07 HTTP error, empty items or missing items -> null', async () => {
        fetchMock.mockResolvedValueOnce(json({}, false)); expect(await fetchYouTubeMeta('x')).toBeNull()
        fetchMock.mockResolvedValueOnce(json({ items: [] })); expect(await fetchYouTubeMeta('x')).toBeNull()
        fetchMock.mockResolvedValueOnce(json({})); expect(await fetchYouTubeMeta('x')).toBeNull()
    })
    it('UT-YTM-12 network error / timeout -> null, and the API key is not logged', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => { })
        fetchMock.mockRejectedValue(new DOMException('request with key=k123 timed out', 'TimeoutError'))
        expect(await fetchYouTubeMeta('x')).toBeNull()
        expect(log).toHaveBeenCalledWith('[youtube-meta]', expect.any(String))
        expect(JSON.stringify(log.mock.calls)).not.toContain('k123')
    })
})

describe('fetchYouTubeMeta: oEmbed fallback (no key)', () => {
    beforeEach(noKey)
    it('UT-YTM-08 asks oEmbed for the watch URL (URL-encoded), never cached, with a timeout', async () => {
        fetchMock.mockResolvedValue(json({ title: 't' }))
        await fetchYouTubeMeta('abc123')
        expect(fetchMock).toHaveBeenCalledWith('https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabc123', init)
    })
    it('UT-YTM-09 maps title / author / thumbnail; duration and embeddable are unknown (null)', async () => {
        fetchMock.mockResolvedValue(json({ title: 'Song', author_name: 'Chan', thumbnail_url: 'https://t/x.jpg' }))
        expect(await fetchYouTubeMeta('abc123')).toEqual({ video_id: 'abc123', title: 'Song', artist: 'Chan', thumb_url: 'https://t/x.jpg', duration_sec: null, embeddable: null })
    })
    it('UT-YTM-10 missing author / thumbnail -> artist null and the ytimg fallback; lengths capped', async () => {
        fetchMock.mockResolvedValue(json({ title: 'T'.repeat(300) }))
        const r = (await fetchYouTubeMeta('vid9'))!
        expect(r.artist).toBeNull(); expect(r.thumb_url).toBe('https://i.ytimg.com/vi/vid9/mqdefault.jpg'); expect(r.title).toHaveLength(200)
        fetchMock.mockResolvedValue(json({ title: 't', author_name: 'A'.repeat(300) }))
        expect((await fetchYouTubeMeta('x'))!.artist).toHaveLength(120)
    })
    it('UT-YTM-11 401 / 404 (private, deleted or embedding disabled) -> null', async () => {
        fetchMock.mockResolvedValue(json({}, false))
        expect(await fetchYouTubeMeta('x')).toBeNull()
    })
})