// apps/web/src/features/music/lib/admin.test.ts   P1   IT-MUSA-01..08 (plan 15.2)
// IT-MUSA-09 (UI shows Thai error text) is a component test; not here.
import { revalidatePath, revalidateTag } from 'next/cache'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import {
    approveSuggestion, deleteTracks, fetchQueue, rejectSuggestion, saveClip, setTrackEnabled, updateTrackMeta,
} from './admin'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, requireModerator: vi.fn(), uid: vi.fn() }))
vi.mock('@/lib/auth/guards', () => ({ requireModerator: h.requireModerator }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.sb.client }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: h.uid }))

let sb: SupabaseMock
const PATH = '/[locale]/admin/music'
const args = (fn: string) => sb.ops(`rpc:${fn}`).find((o) => o[0] === 'args')?.[1] as Record<string, any>
const rpcNames = () => (sb.client.rpc as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])
const hook = { start: 5000, end: 15000, label: 'chorus' }
const approveArgs = (o: Record<string, unknown> = {}) => ({ id: 's1', videoId: 'v', moods: [1, 2], title: ' Song ', artist: 'Art', hooks: [hook], ...o }) as never
const failWith = (fn: string, error: { message: string; code?: string }) => { sb.reset(); sb.on(`rpc:${fn}`, { error }) }

beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.requireModerator.mockReset(); h.requireModerator.mockResolvedValue(undefined)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

const CALLS: [string, string, () => Promise<unknown>, boolean][] = [
    // [export, rpc, call, touches daily vinyl]
    ['approveSuggestion', 'admin_approve_suggestion_hooks', () => approveSuggestion(approveArgs()), true],
    ['saveClip', 'admin_save_clip', () => saveClip({ trackId: 't', clipId: null, start: 5000, end: 15000, label: 'l', isDefault: true }), true],
    ['updateTrackMeta', 'admin_update_track_meta', () => updateTrackMeta({ trackId: 't', title: 'T', artist: 'A', moods: [1] }), true],
    ['setTrackEnabled', 'admin_set_track_enabled', () => setTrackEnabled({ trackId: 't', enabled: false }), true],
    ['deleteTracks', 'admin_delete_tracks', () => deleteTracks(['t1']), true],
    ['rejectSuggestion', 'admin_reject_suggestion', () => rejectSuggestion('s1', 'dup'), false],
]

describe('music admin actions (IT-MUSA)', () => {
    it.each([...CALLS.map(([n, , c]) => [n, c] as const), ['fetchQueue', () => fetchQueue('pending')] as const])(
        'IT-MUSA-01 %s: non-staff -> notFound before any RPC', async (_n, call) => {
            h.requireModerator.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
            await expect(call()).rejects.toThrow('NEXT_NOT_FOUND')
            expect(rpcNames()).toEqual([])
        })

    it('IT-MUSA-02 error: 42501 -> "Admin only"; anything else -> "rpc_failed"; nothing revalidated', async () => {
        failWith('admin_save_clip', { message: 'x', code: '42501' })
        expect(await CALLS[1][2]()).toEqual({ ok: false, error: 'Admin only' })
        failWith('admin_save_clip', { message: 'x', code: '23514' })
        expect(await CALLS[1][2]()).toEqual({ ok: false, error: 'rpc_failed' })
        expect(revalidatePath).not.toHaveBeenCalled(); expect(revalidateTag).not.toHaveBeenCalled()
        expect(console.error).toHaveBeenCalled()
    })

    it.each(CALLS)('IT-MUSA-03 %s success: admin page revalidated; daily-vinyl tag only for the 5 vinyl functions', async (_n, _fn, call, vinyl) => {
        expect(await call()).toEqual({ ok: true })
        expect(revalidatePath).toHaveBeenCalledWith(PATH, 'page')
        // Next 15 signature. On Next 16 revalidateTag needs a 2nd argument (F-NEW-23): update this line with the upgrade.
        if (vinyl) expect(revalidateTag).toHaveBeenCalledWith('daily-vinyl')
        else expect(revalidateTag).not.toHaveBeenCalled()
    })

    describe('IT-MUSA-04 approveSuggestion', () => {
        it('no hooks -> "No hook" without RPC; hooks are rounded; fields passed through', async () => {
            expect(await approveSuggestion(approveArgs({ hooks: [] }))).toEqual({ ok: false, error: 'No hook' })
            expect(rpcNames()).toEqual([])
            await approveSuggestion(approveArgs({ hooks: [{ start: 1000.4, end: 5999.6, label: 'a' }] }))
            expect(args('admin_approve_suggestion_hooks')).toEqual({
                p_id: 's1', p_hooks: [{ start: 1000, end: 6000, label: 'a' }], p_mood_ids: [1, 2], p_title: ' Song ', p_artist: 'Art',
            })
        })
        // F-NEW-25 / F-NEW-21: unlike updateTrackMeta, nothing is validated before the RPC
        it.fails('0 moods is rejected before the RPC', async () => {
            expect((await approveSuggestion(approveArgs({ moods: [] }))).ok).toBe(false)
        })
        it.fails('4 moods is rejected before the RPC', async () => {
            expect((await approveSuggestion(approveArgs({ moods: [1, 2, 3, 4] }))).ok).toBe(false)
        })
        it.fails('blank title is rejected before the RPC', async () => {
            expect((await approveSuggestion(approveArgs({ title: '   ' }))).ok).toBe(false)
        })
        it.fails('hooks undefined returns {ok:false} instead of throwing a TypeError', async () => {
            await expect(approveSuggestion(approveArgs({ hooks: undefined }))).resolves.toMatchObject({ ok: false })
        })
        it.fails('a NaN hook bound is rejected before the RPC', async () => {
            expect((await approveSuggestion(approveArgs({ hooks: [{ start: Number.NaN, end: 9000, label: 'x' }] }))).ok).toBe(false)
        })
    })

    describe('IT-MUSA-05 saveClip', () => {
        it('clipId null = create; values rounded; default flag forwarded', async () => {
            await saveClip({ trackId: 't', clipId: null, start: 5000.6, end: 15000.2, label: 'l', isDefault: false })
            expect(args('admin_save_clip')).toEqual({ p_track: 't', p_clip: null, p_start: 5001, p_end: 15000, p_label: 'l', p_default: false })
            await saveClip({ trackId: 't', clipId: 'c1', start: 5000, end: 15000, label: 'l', isDefault: true })
            expect(args('admin_save_clip').p_clip).toBe('c1')
        })
        // hook-limits.ts (5-60 s) is not applied server-side (F-NEW-25); the DB is the only gate (DB-MUS)
        const BAD_RANGES: [string, number, number][] = [
            ['NaN start', Number.NaN, 9000], ['negative start', -1, 9000], ['end <= start', 9000, 9000],
            ['4.9 s', 0, 4999], ['60.1 s', 0, 60001],
        ]
        for (const [name, start, end] of BAD_RANGES) {
            it.fails(`rejects ${name} before the RPC`, async () => {
                expect((await saveClip({ trackId: 't', clipId: null, start, end, label: 'l', isDefault: false })).ok).toBe(false)
            })
        }
    })

    describe('IT-MUSA-06 updateTrackMeta', () => {
        it('trims title/artist, de-duplicates moods', async () => {
            await updateTrackMeta({ trackId: 't', title: '  Song ', artist: ' A ', moods: [1, 1, 2] })
            expect(args('admin_update_track_meta')).toEqual({ p_track: 't', p_title: 'Song', p_artist: 'A', p_mood_ids: [1, 2] })
        })
        it('blank title -> "Title required"; 0 or 4 moods -> "Pick 1-3 moods"; no RPC', async () => {
            expect(await updateTrackMeta({ trackId: 't', title: '  ', artist: '', moods: [1] })).toEqual({ ok: false, error: 'Title required' })
            expect(await updateTrackMeta({ trackId: 't', title: 'T', artist: '', moods: [] })).toEqual({ ok: false, error: 'Pick 1-3 moods' })
            expect(await updateTrackMeta({ trackId: 't', title: 'T', artist: '', moods: [1, 2, 3, 4] })).toEqual({ ok: false, error: 'Pick 1-3 moods' })
            expect(rpcNames()).toEqual([])
        })
        it('boundary: 3 distinct moods pass; 4 values that collapse to 3 pass', async () => {
            expect((await updateTrackMeta({ trackId: 't', title: 'T', artist: '', moods: [1, 2, 3] })).ok).toBe(true)
            expect((await updateTrackMeta({ trackId: 't', title: 'T', artist: '', moods: [1, 2, 3, 3] })).ok).toBe(true)
        })
        it.fails('NaN / fractional mood ids are rejected (Number() lets them through)', async () => {
            expect((await updateTrackMeta({ trackId: 't', title: 'T', artist: '', moods: [Number.NaN] })).ok).toBe(false)
            expect((await updateTrackMeta({ trackId: 't', title: 'T', artist: '', moods: [1.5] })).ok).toBe(false)
        })
    })

    it('IT-MUSA-07 setTrackEnabled forwards the boolean; deleteTracks([]) is ok without an RPC; ids are forwarded', async () => {
        await setTrackEnabled({ trackId: 't', enabled: false })
        expect(args('admin_set_track_enabled')).toEqual({ p_track: 't', p_enabled: false })
        expect(await deleteTracks([])).toEqual({ ok: true })
        expect(rpcNames()).toEqual(['admin_set_track_enabled'])
        await deleteTracks(['a', 'b'])
        expect(args('admin_delete_tracks')).toEqual({ p_ids: ['a', 'b'] })
    })

    it('IT-MUSA-08 fetchQueue guards, then reads admin_music_queue with the status', async () => {
        sb.on('rpc:admin_music_queue', { data: [{ id: 's' }] })
        expect(await fetchQueue('approved')).toEqual([{ id: 's' }])
        expect(h.requireModerator).toHaveBeenCalledTimes(1)
        expect(args('admin_music_queue')).toEqual({ p_status: 'approved' })
    })
})
