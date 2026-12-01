// apps/web/src/features/music/lib/daily-vinyl.test.ts   P1   IT-VINYL-01..07 (plan 15.2)
// vitest.setup.ts makes unstable_cache a pass-through, so "a failure is not cached" is checked as "the DB is asked again".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { thaiDay } from '@/lib/daily'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { getDailyVinyl } from './daily-vinyl'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, createClient: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({ createClient: h.createClient }))

let sb: SupabaseMock
const ENV = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY }
const track = (o: Record<string, unknown> = {}) => ({
    id: 't1', provider_track_id: 'vid123', title: 'Song', artist: 'Art', duration_sec: 200,
    clips: [{ start_ms: 9000, end_ms: 20000, is_default: true, status: 'active' }], ...o,
})
const clip = (start_ms: number, end_ms: number, is_default = false, status = 'active') => ({ start_ms, end_ms, is_default, status })
const given = (t: unknown) => { sb.on('rpc:pick_daily_vinyl', { data: 't1' }); sb.on('from:music_tracks', { data: t }) }

beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.createClient.mockReset()
    // like the real client: no URL/key -> throws
    h.createClient.mockImplementation((url?: string, key?: string) => { if (!url || !key) throw new Error('supabaseUrl is required.'); return sb.client })
    vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => {
    vi.useRealTimers()
    if (ENV.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url
    if (ENV.anon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ENV.anon
})

describe('getDailyVinyl (IT-VINYL)', () => {
    it('IT-VINYL-01 empty pool (pick returns null) -> track null and NOT logged as an error', async () => {
        sb.on('rpc:pick_daily_vinyl', { data: null })
        expect(await getDailyVinyl()).toEqual({ day: thaiDay(new Date()), track: null })
        expect(console.error).not.toHaveBeenCalled()
        expect(sb.client.from).not.toHaveBeenCalled()
    })

    it('IT-VINYL-02 RPC error / track query error -> track null + console.error', async () => {
        sb.on('rpc:pick_daily_vinyl', { error: { message: 'down' } })
        expect((await getDailyVinyl()).track).toBeNull()
        expect(console.error).toHaveBeenCalledTimes(1)
        sb.reset(); sb.on('rpc:pick_daily_vinyl', { data: 't1' }); sb.on('from:music_tracks', { error: { message: 'x' } })
        expect((await getDailyVinyl()).track).toBeNull()
        expect(console.error).toHaveBeenCalledTimes(2)
    })

    it('IT-VINYL-03 clip choice: default first, else smallest start; inactive and end<=start are ignored; seconds floor/ceil', async () => {
        given(track({ clips: [clip(9000, 20000), clip(30500, 61200, true), clip(1000, 900), clip(0, 9000, true, 'disabled')] }))
        expect((await getDailyVinyl()).track).toEqual({ title: 'Song', artist: 'Art', videoId: 'vid123', startSec: 30, endSec: 62 })
        sb.reset(); given(track({ clips: [clip(9000, 20000), clip(4000, 12000)] }))
        expect((await getDailyVinyl()).track).toMatchObject({ startSec: 4, endSec: 12 })
    })

    it('IT-VINYL-04a no usable clip -> 0..min(duration, 60)', async () => {
        given(track({ clips: null, duration_sec: 200 }))
        expect((await getDailyVinyl()).track).toMatchObject({ startSec: 0, endSec: 60 })
        sb.reset(); given(track({ clips: [], duration_sec: 30 }))
        expect((await getDailyVinyl()).track).toMatchObject({ startSec: 0, endSec: 30 })
    })
    // F-NEW-33
    for (const d of [0, null]) {
        it.fails(`IT-VINYL-04b no clip and duration ${d} must not produce a 0-second range`, async () => {
            given(track({ clips: [], duration_sec: d }))
            const t = (await getDailyVinyl()).track
            expect(t!.endSec).toBeGreaterThan(t!.startSec)
        })
    }

    it.each([
        ['2026-11-25T16:59:59Z', '2026-11-25'],
        ['2026-11-25T17:00:00Z', '2026-11-26'],
        ['2026-12-31T17:00:00Z', '2027-01-01'],
    ])('IT-VINYL-05 %s -> Thai day %s', async (now, day) => {
        vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(now))
        sb.on('rpc:pick_daily_vinyl', { data: null })
        expect((await getDailyVinyl()).day).toBe(day)
    })

    it('IT-VINYL-06 a failed load is not remembered: the next call asks the DB again and can succeed', async () => {
        sb.on('rpc:pick_daily_vinyl', { error: { message: 'down' } })
        expect((await getDailyVinyl()).track).toBeNull()
        sb.reset(); given(track())
        expect((await getDailyVinyl()).track).toMatchObject({ videoId: 'vid123' })
        expect(h.createClient).toHaveBeenCalledTimes(2)
    })

    it('IT-VINYL-07 missing env never throws out of the function; uses the anon key and no persisted session', async () => {
        given(track())
        await getDailyVinyl()
        expect(h.createClient).toHaveBeenCalledWith(
            process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
            { auth: { persistSession: false, autoRefreshToken: false } })
        delete process.env.NEXT_PUBLIC_SUPABASE_URL
        await expect(getDailyVinyl()).resolves.toMatchObject({ track: null })
    })
})
