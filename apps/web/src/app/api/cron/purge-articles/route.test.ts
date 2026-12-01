import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createAdminClient } from '@/lib/supabase/admin'
import { createSupabaseMock, type SupabaseMock } from '../../../../../tests/mocks/supabase'
import * as route from './route'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))

const SECRET = 'cron-test-secret'
const call = (authorization: string | undefined = `Bearer ${SECRET}`) =>
    route.GET(new Request('http://test/api/cron/purge-articles', { headers: authorization ? { authorization } : {} }))
const paths = (n: number) => Array.from({ length: n }, (_, i) => `u1/${i}.webp`)

let sb: SupabaseMock
const remove = vi.fn()
const bucket = vi.fn(() => ({ remove }))
const purgeable = (...rows: { article_id: string; paths: string[] }[]) => sb.on('rpc:purgeable_articles', { data: rows })
const deletedIds = () => sb.ops('rpc:hard_delete_articles')

beforeEach(() => {
    vi.stubEnv('CRON_SECRET', SECRET)
    sb = createSupabaseMock()
    vi.mocked(createAdminClient).mockReset().mockReturnValue({ ...sb.client, storage: { from: bucket } } as never)
    remove.mockReset().mockResolvedValue({ error: null })
    bucket.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => { vi.unstubAllEnvs() })

describe('cron/purge-articles', () => {
    it.each(['', 'Bearer wrong', SECRET, `Bearer ${SECRET}x`, `Bearer ${'x'.repeat(SECRET.length)}`])(
        'IT-PURGE-01 refuses the authorization header %j', async (header) => {
            expect((await call(header)).status).toBe(401)
            expect(createAdminClient).not.toHaveBeenCalled()
        })

    it('IT-PURGE-02 refuses everything when no secret is configured', async () => {
        vi.stubEnv('CRON_SECRET', '')
        expect((await call('Bearer ')).status).toBe(401)
        expect(createAdminClient).not.toHaveBeenCalled()
    })

    it('IT-PURGE-03 asks for at most 100 articles deleted over 30 days ago', async () => {
        await call()
        expect(sb.ops('rpc:purgeable_articles')).toContainEqual(['args', { p_days: 30, p_limit: 100 }])
    })

    it('IT-PURGE-04 does nothing destructive when there is nothing to purge', async () => {
        await expect((await call()).json()).resolves.toEqual({ scanned: 0, deleted: 0, failed: 0 })
        expect(remove).not.toHaveBeenCalled()
        expect(sb.client.rpc).toHaveBeenCalledTimes(1)
    })

    it('IT-PURGE-05 removes files, then deletes the articles', async () => {
        purgeable({ article_id: 'a1', paths: paths(1) }, { article_id: 'a2', paths: [] })
        sb.on('rpc:hard_delete_articles', { data: 2 })
        await expect((await call()).json()).resolves.toEqual({ scanned: 2, deleted: 2, failed: 0 })
        expect(bucket).toHaveBeenCalledWith('article-covers')
        expect(remove.mock.calls).toEqual([[paths(1)]])
        expect(deletedIds()).toContainEqual(['args', { p_ids: ['a1', 'a2'] }])
    })

    it('IT-PURGE-06 removes files in chunks of 100', async () => {
        purgeable({ article_id: 'a1', paths: paths(201) })
        await call()
        expect(remove.mock.calls.map((c) => c[0].length)).toEqual([100, 100, 1])
    })

    it('IT-PURGE-07 keeps an article whose files could not be removed', async () => {
        purgeable({ article_id: 'a1', paths: paths(150) }, { article_id: 'a2', paths: paths(1) })
        remove.mockResolvedValueOnce({ error: { message: 'storage down' } })
        sb.on('rpc:hard_delete_articles', { data: 1 })
        await expect((await call()).json()).resolves.toEqual({ scanned: 2, deleted: 1, failed: 1 })
        expect(remove).toHaveBeenCalledTimes(2)
        expect(deletedIds()).toContainEqual(['args', { p_ids: ['a2'] }])
    })

    it('IT-PURGE-08 deletes nothing when every removal fails', async () => {
        purgeable({ article_id: 'a1', paths: paths(1) })
        remove.mockResolvedValue({ error: { message: 'storage down' } })
        await expect((await call()).json()).resolves.toEqual({ scanned: 1, deleted: 0, failed: 1 })
        expect(deletedIds()).toEqual([])
    })

    it('IT-PURGE-09 answers 500 and touches no file when the listing fails', async () => {
        sb.on('rpc:purgeable_articles', { error: { message: 'boom' } })
        expect((await call()).status).toBe(500)
        expect(remove).not.toHaveBeenCalled()
    })

    it('IT-PURGE-10 answers 500 when the hard delete fails', async () => {
        purgeable({ article_id: 'a1', paths: [] })
        sb.on('rpc:hard_delete_articles', { error: { message: 'boom' } })
        expect((await call()).status).toBe(500)
    })

    it('IT-PURGE-11 exports GET as its only HTTP method', () => {
        expect(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((m) => m in route)).toEqual(['GET'])
    })
})
