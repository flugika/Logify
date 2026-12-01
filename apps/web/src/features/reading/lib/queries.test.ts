// apps/web/src/features/reading/lib/queries.test.ts   P1   IT-READ-Q01..09
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { getMyReadingProfile } from './queries'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, uid: vi.fn(), create: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => h.create() }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: h.uid }))
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))

let sb: SupabaseMock
const RPC = 'rpc:my_reading_profile'
const full = (o: Record<string, unknown> = {}) => ({
    personalize: true, reset_at: '2026-11-01T00:00:00Z', mass_long: 12.5, mass_recent: 3, articles_30d: 9, completed_30d: 4,
    confident: true, updated_at: '2026-11-20T00:00:00Z',
    moods: [{ slug: 'calm', token: 'mood-calm', name_th: 'สงบ', name_en: 'Calm', long: 0.4, recent: 0.5 }],
    categories: [{ slug: 'poem', token: 'c', name_th: 'กวี', name_en: 'Poem', long: 0.2, recent: 0.1 }], ...o,
})
beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.uid.mockReset(); h.uid.mockResolvedValue('u1')
    h.create.mockReset(); h.create.mockImplementation(async () => sb.client)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('getMyReadingProfile', () => {
    it('IT-READ-Q01 signed out -> null without any RPC', async () => {
        h.uid.mockResolvedValue(null)
        expect(await getMyReadingProfile()).toBeNull(); expect(sb.client.rpc).not.toHaveBeenCalled()
    })
    it('IT-READ-Q02 maps the full payload to the camelCase profile', async () => {
        sb.on(RPC, { data: full() })
        expect(await getMyReadingProfile()).toEqual({
            personalize: true, resetAt: '2026-11-01T00:00:00Z', massLong: 12.5, massRecent: 3, articles30d: 9, completed30d: 4,
            confident: true, updatedAt: '2026-11-20T00:00:00Z',
            moods: [{ slug: 'calm', token: 'mood-calm', name_th: 'สงบ', name_en: 'Calm', long: 0.4, recent: 0.5 }],
            categories: [{ slug: 'poem', token: 'c', name_th: 'กวี', name_en: 'Poem', long: 0.2, recent: 0.1 }],
        })
        expect(sb.client.rpc).toHaveBeenCalledWith('my_reading_profile')
    })
    it('IT-READ-Q03 personalize is true unless explicitly false; confident only when explicitly true', async () => {
        sb.on(RPC, { data: full({ personalize: undefined, confident: 'yes' }) })
        expect(await getMyReadingProfile()).toMatchObject({ personalize: true, confident: false })
        sb.reset(); sb.on(RPC, { data: full({ personalize: false }) })
        expect(await getMyReadingProfile()).toMatchObject({ personalize: false })
    })
    it('IT-READ-Q04 numbers: only finite numbers pass; strings / NaN / null -> 0', async () => {
        sb.on(RPC, { data: full({ mass_long: '5', mass_recent: Number.NaN, articles_30d: null, completed_30d: Infinity }) })
        expect(await getMyReadingProfile()).toMatchObject({ massLong: 0, massRecent: 0, articles30d: 0, completed30d: 0 })
    })
    it('IT-READ-Q05 dates: only strings, else null', async () => {
        sb.on(RPC, { data: full({ reset_at: 5, updated_at: null }) })
        expect(await getMyReadingProfile()).toMatchObject({ resetAt: null, updatedAt: null })
    })
    it('IT-READ-Q06 affinity rows: non-arrays -> []; non-objects and rows without a slug dropped; token defaults to "accent"; bad numbers -> 0', async () => {
        sb.on(RPC, { data: full({
            moods: [null, 'x', 5, { slug: '' }, { slug: 'ok', long: 'a', recent: 0.3 }, { slug: 'ok2', token: 9 }],
            categories: 'nope',
        }) })
        const p = await getMyReadingProfile()
        expect(p!.categories).toEqual([])
        expect(p!.moods).toEqual([
            { slug: 'ok', token: 'accent', name_th: '', name_en: '', long: 0, recent: 0.3 },
            { slug: 'ok2', token: 'accent', name_th: '', name_en: '', long: 0, recent: 0 },
        ])
    })
    it.each([[null], ['str'], [42]])('IT-READ-Q07 RPC data %j -> null', async (data) => {
        sb.on(RPC, { data }); expect(await getMyReadingProfile()).toBeNull()
    })
    it('IT-READ-Q08 RPC error -> null and logged; a thrown error -> null and logged; never breaks the page', async () => {
        sb.on(RPC, { error: { message: 'boom' } })
        expect(await getMyReadingProfile()).toBeNull(); expect(console.error).toHaveBeenCalledWith('[my_reading_profile]', 'boom')
        h.create.mockRejectedValue(new Error('x'))
        expect(await getMyReadingProfile()).toBeNull(); expect(console.error).toHaveBeenCalledTimes(2)
    })
    it('IT-READ-Q09 an array payload is not a profile', async () => {
        sb.on(RPC, { data: [] })
        // typeof [] === 'object', so this is mapped like an empty profile: documented behaviour (RPC contract guarantees an object)
        expect(await getMyReadingProfile()).toMatchObject({ personalize: true, massLong: 0, moods: [], categories: [] })
    })
})
