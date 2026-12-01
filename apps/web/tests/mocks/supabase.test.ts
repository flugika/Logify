import { describe, it, expect } from 'vitest'
import { createSupabaseMock } from './supabase'

const TH_HELLO = '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35' // Thai sample written as an escape so the source stays English-only

describe('createSupabaseMock', () => {
    it('records filters and returns scripted data for maybeSingle()', async () => {
        const sb = createSupabaseMock().on('from:articles', { data: { id: 'a1' } })
        const r = await sb.client.from('articles').select('*').eq('slug', TH_HELLO).is('deleted_at', null).maybeSingle()
        expect(r).toEqual({ data: { id: 'a1' }, error: null, count: null })
        expect(sb.ops('from:articles')).toEqual([['select', '*'], ['eq', 'slug', TH_HELLO], ['is', 'deleted_at', null], ['maybeSingle']])
    })
    it('resolves when the builder itself is awaited (list queries)', async () => {
        const sb = createSupabaseMock().on('from:books', { data: [{ id: 1 }, { id: 2 }] })
        const r = await sb.client.from('books').select('*').limit(2)
        expect(r.data).toHaveLength(2)
    })
    it('consumes queued results in order and repeats the last', async () => {
        const sb = createSupabaseMock().on('rpc:x', { data: 1 }).on('rpc:x', { data: 2 })
        expect((await sb.client.rpc('x')).data).toBe(1)
        expect((await sb.client.rpc('x')).data).toBe(2)
        expect((await sb.client.rpc('x')).data).toBe(2)
    })
    it('surfaces errors and rpc args', async () => {
        const sb = createSupabaseMock().on('rpc:notif_list', { error: { message: 'boom' } })
        const r = await sb.client.rpc('notif_list', { p_limit: 5 })
        expect(r.error).toEqual({ message: 'boom' })
        expect(sb.ops('rpc:notif_list')).toContainEqual(['args', { p_limit: 5 }])
    })
    it('auth.getUser returns the scripted user, null by default', async () => {
        const sb = createSupabaseMock()
        expect((await sb.client.auth.getUser()).data.user).toBeNull()
        sb.setUser({ id: 'u1' })
        expect((await sb.client.auth.getUser()).data.user).toEqual({ id: 'u1' })
    })
})
