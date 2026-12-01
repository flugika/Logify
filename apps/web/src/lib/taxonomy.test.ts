// apps/web/src/lib/taxonomy.test.ts   P1   UT-TAX-01..
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ result: { data: [] as unknown, error: null as unknown }, calls: [] as [string, ...unknown[]][], from: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
    createClient: async () => ({ from: h.from }),
}))

import { getActiveMoods, getAllMoods, getCategories, getMoods } from './taxonomy'

/** chain recorder: every builder method records its call and returns the chain; returns() resolves with the configured result */
function chain() {
    const c: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order']) c[m] = (...a: unknown[]) => { h.calls.push([m, ...a]); return c }
    c.returns = () => { h.calls.push(['returns']); return Promise.resolve(h.result) }
    return c
}

beforeEach(() => {
    h.calls.length = 0; h.result = { data: [], error: null }
    h.from.mockReset(); h.from.mockImplementation((table: string) => { h.calls.push(['from', table]); return chain() })
})

const SELECT_TAX = 'slug, name_th, name_en, color_token'
const SELECT_MOOD = 'id, slug, name_th, name_en, color_token'
const TH_KO = '\u0e01' // Thai sample written as an escape so the source stays English-only

describe('getCategories / getMoods', () => {
    it.each([['categories', getCategories], ['moods', getMoods]] as const)('UT-TAX-01 %s: reads that table, selects the 4 taxonomy columns, orders by sort_order then id', async (table, fn) => {
        const rows = [{ slug: 'a', name_th: TH_KO, name_en: 'A', color_token: 'accent' }]
        h.result = { data: rows, error: null }
        expect(await fn()).toEqual(rows)
        expect(h.calls).toEqual([['from', table], ['select', SELECT_TAX], ['order', 'sort_order'], ['order', 'id'], ['returns']])
    })
    it.each([getCategories, getMoods])('UT-TAX-02 a Supabase error is thrown, not swallowed', async (fn) => {
        const err = new Error('boom'); h.result = { data: null, error: err }
        await expect(fn()).rejects.toBe(err)
    })
})

describe('getActiveMoods', () => {
    it('UT-TAX-03 only is_active moods, with id + colour, ordered by sort_order then id', async () => {
        h.result = { data: [{ id: 1 }], error: null }
        expect(await getActiveMoods()).toEqual([{ id: 1 }])
        expect(h.calls).toEqual([['from', 'moods'], ['select', SELECT_MOOD], ['eq', 'is_active', true], ['order', 'sort_order'], ['order', 'id'], ['returns']])
    })
    it('UT-TAX-04 error -> throws', async () => {
        h.result = { data: null, error: new Error('x') }
        await expect(getActiveMoods()).rejects.toThrow('x')
    })
})

describe('getAllMoods', () => {
    it('UT-TAX-05 admin list: NO is_active filter (inactive moods included)', async () => {
        h.result = { data: [{ id: 1 }, { id: 2 }], error: null }
        expect(await getAllMoods()).toHaveLength(2)
        expect(h.calls).toEqual([['from', 'moods'], ['select', SELECT_MOOD], ['order', 'sort_order'], ['order', 'id'], ['returns']])
        expect(h.calls.some((c) => c[0] === 'eq')).toBe(false)
    })
    it('UT-TAX-06 error -> throws', async () => {
        const err = new Error('nope'); h.result = { data: null, error: err }
        await expect(getAllMoods()).rejects.toBe(err)
    })
})
