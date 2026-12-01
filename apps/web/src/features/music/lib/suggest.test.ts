// apps/web/src/features/music/lib/suggest.test.ts   P0/P1   IT-SUG-01..16
// youtube.ts / hook-limits.ts are real (pure); the YouTube network call (youtube-meta) and Supabase are the boundaries.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { HOOK_MAX_MS, HOOK_MIN_MS } from './hook-limits'
import { lookupVideo, submitSuggestion } from './suggest'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, uid: vi.fn(), meta: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => h.sb.client }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: h.uid }))
vi.mock('./youtube-meta', () => ({ fetchYouTubeMeta: h.meta }))

let sb: SupabaseMock
const URL_OK = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
const ID = 'dQw4w9WgXcQ'
const META = { title: 'Song', artist: 'Art', thumb_url: 'https://i.ytimg.com/x.jpg', duration_sec: 200, embeddable: true }
const RL = 'rpc:check_rate_limit', SUB = 'rpc:submit_music_suggestion'
const args = (key: string) => sb.ops(key).find((o) => o[0] === 'args')?.[1] as Record<string, any>
const rpcNames = () => (sb.client.rpc as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])
const sub = (o: Record<string, unknown> = {}) => submitSuggestion({ url: URL_OK, start: 10_000, end: 30_000, moods: [1, 2], note: ' hi ', ...o } as never)

beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.uid.mockReset(); h.uid.mockResolvedValue('u1')
    h.meta.mockReset(); h.meta.mockResolvedValue({ ...META })
    sb.on(RL, { data: true })                       // true = allowed, false = over the limit
    sb.on(SUB, { data: 'sug-1' })
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('lookupVideo', () => {
    it('IT-SUG-01 signed out -> unauthenticated; nothing is asked of the DB or YouTube', async () => {
        h.uid.mockResolvedValue(null)
        expect(await lookupVideo(URL_OK)).toEqual({ ok: false, error: 'unauthenticated' })
        expect(rpcNames()).toEqual([]); expect(h.meta).not.toHaveBeenCalled()
    })
    it('IT-SUG-02 rate limit 30 / 600 s per user; over the limit -> rate_limited before any YouTube call', async () => {
        sb.reset(); sb.on(RL, { data: false })
        expect(await lookupVideo(URL_OK)).toEqual({ ok: false, error: 'rate_limited' })
        expect(args(RL)).toEqual({ p_key: 'yt_lookup:u1', p_max: 30, p_window_seconds: 600 })
        expect(h.meta).not.toHaveBeenCalled()
    })
    it('IT-SUG-03 the limiter failing is fail-open (documented choice: same as login)', async () => {
        sb.reset(); sb.on(RL, { error: { message: 'down' } })
        expect((await lookupVideo(URL_OK)).ok).toBe(true)
    })
    it.each([['https://example.com/watch?v=dQw4w9WgXcQ'], ['not a url'], ['']])('IT-SUG-04 link %j -> invalid_link', async (u) => {
        expect(await lookupVideo(u)).toEqual({ ok: false, error: 'invalid_link' })
        expect(h.meta).not.toHaveBeenCalled()
    })
    it('IT-SUG-05 no metadata -> not_found; embeddable=false -> not_embeddable', async () => {
        h.meta.mockResolvedValue(null)
        expect(await lookupVideo(URL_OK)).toEqual({ ok: false, error: 'not_found' })
        h.meta.mockResolvedValue({ ...META, embeddable: false })
        expect(await lookupVideo(URL_OK)).toEqual({ ok: false, error: 'not_embeddable' })
        expect(h.meta).toHaveBeenCalledWith(ID)
    })
    it('IT-SUG-06 success: flags from the two head-count queries (library by video id; my pending/duplicate suggestions)', async () => {
        sb.on('from:music_tracks', { count: 1 }); sb.on('from:music_suggestions', { count: 0 })
        expect(await lookupVideo(URL_OK)).toEqual({ ok: true, meta: META, inLibrary: true, alreadySent: false })
        expect(sb.ops('from:music_tracks')).toContainEqual(['eq', 'provider_track_id', ID])
        expect(sb.ops('from:music_suggestions')).toContainEqual(['eq', 'suggested_by', 'u1'])
        expect(sb.ops('from:music_suggestions')).toContainEqual(['in', 'status', ['pending', 'duplicate']])
        sb.reset(); sb.on(RL, { data: true }); sb.on('from:music_tracks', { count: null }); sb.on('from:music_suggestions', { count: 3 })
        expect(await lookupVideo(URL_OK)).toMatchObject({ inLibrary: false, alreadySent: true })
    })
})

describe('submitSuggestion', () => {
    it('IT-SUG-07 signed out -> unauthenticated, nothing else runs', async () => {
        h.uid.mockResolvedValue(null)
        expect(await sub()).toEqual({ ok: false, error: 'unauthenticated' })
        expect(rpcNames()).toEqual([])
    })

    it.each([
        ['start NaN', { start: Number.NaN }], ['start "abc"', { start: 'abc' }], ['end Infinity', { end: Infinity }],
        ['negative start', { start: -1 }],
        ['shorter than the minimum', { start: 0, end: HOOK_MIN_MS - 1 }],
        ['longer than the maximum', { start: 0, end: HOOK_MAX_MS + 1 }],
        ['end before start', { start: 20_000, end: 10_000 }],
    ])('IT-SUG-08 hook %s -> invalid_hook before the rate limit is charged', async (_n, o) => {
        expect(await sub(o)).toEqual({ ok: false, error: 'invalid_hook' })
        expect(rpcNames()).toEqual([]); expect(h.meta).not.toHaveBeenCalled()
    })
    it('IT-SUG-08 boundaries: exactly min and exactly max are accepted; fractions are rounded; numeric strings work', async () => {
        expect((await sub({ start: 0, end: HOOK_MIN_MS })).ok).toBe(true)
        expect((await sub({ start: 0, end: HOOK_MAX_MS })).ok).toBe(true)
        await sub({ start: '1000.4', end: '9000.6' })
        expect(args(SUB)).toMatchObject({ p_start: 1000, p_end: 9001 })
    })

    it.each([
        ['not an array', 'x'], ['empty', []], ['only invalid ids', [0, -1, 1.5, Number.NaN, 'a']], ['4 distinct', [1, 2, 3, 4]],
    ])('IT-SUG-09 moods %s -> invalid_moods', async (_n, moods) => {
        expect(await sub({ moods })).toEqual({ ok: false, error: 'invalid_moods' })
        expect(rpcNames()).toEqual([])
    })
    it('IT-SUG-09 moods: duplicates collapse, numeric strings accepted, junk entries dropped, 3 allowed', async () => {
        await sub({ moods: [2, '2', 2, 0, 'x'] }); expect(args(SUB).p_moods).toEqual([2])
        await sub({ moods: [3, 1, 2] }); expect(args(SUB).p_moods).toEqual([3, 1, 2])
        await sub({ moods: [1, 1, 1, 1] }); expect(args(SUB).p_moods).toEqual([1])
    })

    it('IT-SUG-10 rate limit 10 / hour per user; over -> rate_limited with no YouTube call and no insert', async () => {
        sb.reset(); sb.on(RL, { data: false })
        expect(await sub()).toEqual({ ok: false, error: 'rate_limited' })
        expect(args(RL)).toEqual({ p_key: 'yt_submit:u1', p_max: 10, p_window_seconds: 3600 })
        expect(h.meta).not.toHaveBeenCalled(); expect(rpcNames()).toEqual(['check_rate_limit'])
    })

    it('IT-SUG-11 link / metadata failures are reported and nothing is inserted', async () => {
        expect(await sub({ url: 'https://example.com/x' })).toEqual({ ok: false, error: 'invalid_link' })
        h.meta.mockResolvedValue(null); expect(await sub()).toEqual({ ok: false, error: 'not_found' })
        h.meta.mockResolvedValue({ ...META, embeddable: false }); expect(await sub()).toEqual({ ok: false, error: 'not_embeddable' })
        expect(rpcNames()).not.toContain('submit_music_suggestion')
    })

    it('IT-SUG-12 the RPC gets server-side data only: canonical URL built from the parsed id, title/artist/thumb/duration from YouTube, not from the client', async () => {
        const r = await sub({ url: `${URL_OK}&list=evil`, title: 'CLIENT TITLE', artist: 'CLIENT' })
        expect(r).toEqual({ ok: true, id: 'sug-1' })
        expect(args(SUB)).toEqual({
            p_user: 'u1', p_url: `https://www.youtube.com/watch?v=${ID}`, p_video: ID,
            p_title: 'Song', p_artist: 'Art', p_thumb: META.thumb_url, p_duration: 200, p_embeddable: true,
            p_start: 10_000, p_end: 30_000, p_moods: [1, 2], p_note: 'hi',
        })
    })

    it('IT-SUG-13 note: trimmed, cut at 200, null/undefined -> ""', async () => {
        await sub({ note: `  ${'n'.repeat(300)}  ` }); expect(args(SUB).p_note).toHaveLength(200)
        await sub({ note: null }); expect(args(SUB).p_note).toBe('')
        await sub({ note: undefined }); expect(args(SUB).p_note).toBe('')
    })

    it.each([
        [{ message: 'invalid_link', code: 'P0001' }, 'invalid_link'], [{ message: 'not_embeddable' }, 'not_embeddable'],
        [{ message: 'invalid_hook' }, 'invalid_hook'], [{ message: 'invalid_moods' }, 'invalid_moods'], [{ message: 'rate_limited' }, 'rate_limited'],
        [{ message: 'permission denied', code: '42501' }, 'unauthenticated'], [{ message: 'boom' }, 'unknown'],
    ])('IT-SUG-14 RPC error %j -> %s (logged, raw message not returned)', async (error, want) => {
        sb.reset(); sb.on(RL, { data: true }); sb.on(SUB, { error })
        expect(await sub()).toEqual({ ok: false, error: want })
        expect(console.error).toHaveBeenCalled()
    })

    it('IT-SUG-15 a client-supplied non-string url cannot crash the action', async () => {
        for (const url of [null, undefined, 123, {}, ['a']]) await expect(sub({ url })).resolves.toMatchObject({ ok: false })
    })
    it.fails('IT-SUG-16 an absurdly long url is rejected before parsing (no length cap today)', async () => {
        await sub({ url: `${URL_OK}&x=${'a'.repeat(100_000)}` })
        expect(h.meta).not.toHaveBeenCalled()
    })
})
