// apps/web/src/features/music/lib/queries.test.ts   P1   IT-MUSQ-01..05 (plan 15.2)
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { getAdminLibrary, getAdminQueue, getClip, getMySuggestions, getPublicTracks, getTrackOptions } from './queries'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, uid: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.sb.client }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: h.uid }))

let sb: SupabaseMock
const args = (key: string) => sb.ops(key).find((o) => o[0] === 'args')?.[1]
const op = (key: string, m: string) => sb.ops(key).find((o) => o[0] === m)
beforeEach(() => { sb = createSupabaseMock(); h.sb = sb; h.uid.mockReset(); h.uid.mockResolvedValue('u1') })

describe('getPublicTracks / getMySuggestions', () => {
    it('IT-MUSQ-01 music_library_public with p_limit 200; error -> throw; null -> []', async () => {
        expect(await getPublicTracks()).toEqual([])
        expect(args('rpc:music_library_public')).toEqual({ p_limit: 200 })
        sb.on('rpc:music_library_public', { error: { message: 'x' } })
        await expect(getPublicTracks()).rejects.toMatchObject({ message: 'x' })
    })

    it('IT-MUSQ-02 getMySuggestions: signed out -> [] without querying; own rows only; limit 100; duplicate shown as pending; no ai_verdict', async () => {
        h.uid.mockResolvedValue(null)
        expect(await getMySuggestions()).toEqual([])
        expect(sb.client.from).not.toHaveBeenCalled()
        h.uid.mockResolvedValue('u1')
        sb.on('from:music_suggestions', {
            data: [
                { id: 's1', provider_track_id: 'vid1', title: 'T', artist: null, thumb_url: null, status: 'duplicate', reason: null, created_at: 'c', ai_verdict: { x: 1 } },
                { id: 's2', provider_track_id: 'vid2', title: 'T2', artist: 'A', thumb_url: 't', status: 'rejected', reason: 'no', created_at: 'c' },
            ],
        })
        const r = await getMySuggestions()
        expect(sb.ops('from:music_suggestions')).toContainEqual(['eq', 'suggested_by', 'u1'])
        expect(sb.ops('from:music_suggestions')).toContainEqual(['limit', 100])
        expect(String(op('from:music_suggestions', 'select')![1])).not.toContain('ai_verdict')
        expect(r.map((x) => x.status)).toEqual(['pending', 'rejected'])
        expect(Object.keys(r[0]).sort()).toEqual(['artist', 'created_at', 'id', 'reason', 'status', 'thumb_url', 'title', 'video_id'])
        expect(r[0].video_id).toBe('vid1')
    })
})

describe('getClip (IT-MUSQ-03)', () => {
    const clip = (t: Record<string, unknown> = {}) => ({
        id: 'c1', track_id: 't1', start_ms: 1000, end_ms: 9000, label: 'L',
        track: { id: 't1', provider_track_id: 'vid', title: 'Song', artist: 'Art', duration_sec: 200, availability: 'available', embeddable: true, ...t },
    })
    it('null id -> null without a query; no row / no track -> null', async () => {
        expect(await getClip(null)).toBeNull()
        expect(sb.client.from).not.toHaveBeenCalled()
        expect(await getClip('c1')).toBeNull()
        sb.on('from:music_clips', { data: { id: 'c1', track: null } })
        expect(await getClip('c1')).toBeNull()
    })
    it('maps the track; embeddable=false -> unavailable; artist null -> empty string; clip fields stay on the clip', async () => {
        sb.on('from:music_clips', { data: clip() })
        const ok = await getClip('c1')
        expect(ok!.track).toEqual({ id: 't1', provider_track_id: 'vid', title: 'Song', artist: 'Art', duration_sec: 200, availability: 'available' })
        expect(ok!.clip).toMatchObject({ id: 'c1', start_ms: 1000, end_ms: 9000 })
        sb.reset(); sb.on('from:music_clips', { data: clip({ embeddable: false, artist: null }) })
        const bad = await getClip('c1')
        expect(bad!.track.availability).toBe('unavailable'); expect(bad!.track.artist).toBe('')
    })
    // F-NEW-24
    it.fails('a disabled clip / unapproved track is not returned (query must filter on status)', async () => {
        sb.on('from:music_clips', { data: clip() })
        await getClip('c1')
        expect(JSON.stringify(sb.ops('from:music_clips'))).toMatch(/status/)
    })
})

describe('getTrackOptions (IT-MUSQ-04)', () => {
    const t = (id: string, o: Record<string, unknown> = {}) => ({
        id, provider_track_id: `v-${id}`, duration_sec: 100, title: `T-${id}`, artist: null, embeddable: true,
        clips: [{ id: `${id}-c`, label: 'x', start_ms: 0, end_ms: 9000, is_default: true, status: 'active' }], ...o,
    })
    it('drops embeddable=false and tracks without an active hook; default hook first then start_ms; blank label -> "Hook n"', async () => {
        sb.on('from:music_tracks', {
            data: [
                t('a', {
                    clips: [
                        { id: 'c2', label: '', start_ms: 5000, end_ms: 15000, is_default: false, status: 'active' },
                        { id: 'c1', label: 'Main', start_ms: 9000, end_ms: 19000, is_default: true, status: 'active' },
                        { id: 'c3', label: 'old', start_ms: 0, end_ms: 9000, is_default: false, status: 'disabled' },
                        { id: 'c4', label: '', start_ms: 1000, end_ms: 9000, is_default: false, status: 'active' },
                    ],
                }),
                t('b', { embeddable: false }),
                t('c', { clips: [{ id: 'x', label: '', start_ms: 0, end_ms: 9000, is_default: true, status: 'disabled' }] }),
                t('d'),
            ],
        })
        const r = await getTrackOptions()
        expect(r.map((x) => x.id)).toEqual(['a', 'd'])
        expect(r[0].hooks.map((x) => [x.id, x.label])).toEqual([['c1', 'Main'], ['c4', 'Hook 2'], ['c2', 'Hook 3']])
        expect(r[1]).toMatchObject({ artist: '', videoId: 'v-d', durationSec: 100 })
        expect(sb.ops('from:music_tracks')).toContainEqual(['order', 'title'])
    })
    // F-NEW-24
    it.fails('has a row limit (the whole library is fetched today)', async () => {
        await getTrackOptions().catch(() => { })
        expect(op('from:music_tracks', 'limit')).toBeTruthy()
    })
    it.fails('filters on approved / available tracks in the query', async () => {
        await getTrackOptions().catch(() => { })
        expect(JSON.stringify(sb.ops('from:music_tracks'))).toMatch(/approved|availability/)
    })
})

describe('admin reads (IT-MUSQ-05)', () => {
    it('getAdminQueue defaults to pending; passes the status; getAdminLibrary has no arguments', async () => {
        await getAdminQueue()
        expect(args('rpc:admin_music_queue')).toEqual({ p_status: 'pending' })
        await getAdminQueue('approved')
        expect(args('rpc:admin_music_queue')).toEqual({ p_status: 'approved' })
        expect(await getAdminLibrary()).toEqual([])
        expect(sb.client.rpc).toHaveBeenCalledWith('admin_music_library')
    })
    it('non-staff: the DB error (42501) is thrown, not swallowed', async () => {
        sb.on('rpc:admin_music_queue', { error: { message: 'forbidden', code: '42501' } })
        sb.on('rpc:admin_music_library', { error: { message: 'forbidden', code: '42501' } })
        await expect(getAdminQueue()).rejects.toMatchObject({ code: '42501' })
        await expect(getAdminLibrary()).rejects.toMatchObject({ code: '42501' })
    })
})
