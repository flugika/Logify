// apps/web/src/features/reports/lib/admin.test.ts   P0/P1   IT-REPA-01..10
// Moderation of articles: the guard, argument checks, error mapping and cache invalidation of the server actions.
import { revalidatePath } from 'next/cache'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { deleteArticle, fetchArticleContent, resolveReports, restoreArticle } from './admin'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, requireModerator: vi.fn() }))
vi.mock('@/lib/auth/guards', () => ({ requireModerator: h.requireModerator }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.sb.client }))

let sb: SupabaseMock
const ID = '11111111-1111-4111-8111-111111111111'
const args = (fn: string) => sb.ops(`rpc:${fn}`).find((o) => o[0] === 'args')?.[1] as Record<string, any>
const rpcCount = () => (sb.client.rpc as ReturnType<typeof vi.fn>).mock.calls.length

beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.requireModerator.mockReset(); h.requireModerator.mockResolvedValue(undefined)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

const ALL: [string, () => Promise<unknown>][] = [
    ['resolveReports', () => resolveReports({ articleId: ID, action: 'hide' })],
    ['restoreArticle', () => restoreArticle({ articleId: ID })],
    ['deleteArticle', () => deleteArticle({ articleId: ID })],
    ['fetchArticleContent', () => fetchArticleContent(ID)],
]

describe('report admin actions', () => {
    it.each(ALL)('IT-REPA-01 %s: non-staff -> notFound before any RPC', async (_n, call) => {
        h.requireModerator.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
        await expect(call()).rejects.toThrow('NEXT_NOT_FOUND')
        expect(rpcCount()).toBe(0)
    })

    it.each([
        ['resolve: bad id', () => resolveReports({ articleId: 'x', action: 'hide' })],
        ['resolve: bad action', () => resolveReports({ articleId: ID, action: 'delete' as never })],
        ['restore: bad id', () => restoreArticle({ articleId: '1' })],
        ['delete: bad id', () => deleteArticle({ articleId: '' })],
        ['content: bad id', () => fetchArticleContent('nope')],
    ])('IT-REPA-02 %s -> not_found, no RPC', async (_n, call) => {
        expect(await call()).toEqual({ ok: false, error: 'not_found' })
        expect(rpcCount()).toBe(0)
    })

    it('IT-REPA-03 resolveReports: action and trimmed note (<= 200, empty -> null) reach the right RPC', async () => {
        await resolveReports({ articleId: ID, action: 'dismiss', note: `  ${'n'.repeat(300)}  ` })
        expect(args('admin_resolve_article_reports')).toEqual({ p_article: ID, p_action: 'dismiss', p_note: 'n'.repeat(200) })
        await resolveReports({ articleId: ID, action: 'hide', note: '   ' })
        expect(args('admin_resolve_article_reports').p_note).toBeNull()
        await resolveReports({ articleId: ID, action: 'hide' })
        expect(args('admin_resolve_article_reports').p_note).toBeNull()
    })
    it('IT-REPA-04 restore / delete call their own RPCs with article + note', async () => {
        await restoreArticle({ articleId: ID, note: 'ok' }); expect(args('admin_restore_article')).toEqual({ p_article: ID, p_note: 'ok' })
        await deleteArticle({ articleId: ID }); expect(args('admin_delete_article')).toEqual({ p_article: ID, p_note: null })
    })

    it.each([
        [{ code: '42501', message: '' }, 'forbidden'], [{ message: 'article_not_found' }, 'not_found'],
        [{ message: 'nothing_to_resolve' }, 'nothing'], [{ message: 'not_hidden' }, 'not_hidden'],
        [{ message: 'ownership_required' }, 'cannot_publish'], [{ message: 'empty_content' }, 'cannot_publish'],
        [{ message: 'not_reported' }, 'not_reported'], [{ message: 'boom', code: 'XX000' }, 'failed'], [{ message: undefined }, 'failed'],
    ])('IT-REPA-05 RPC error %j -> %s', async (error, want) => {
        sb.on('rpc:admin_restore_article', { error: error as never })
        expect(await restoreArticle({ articleId: ID })).toEqual({ ok: false, error: want })
        expect(console.error).toHaveBeenCalled()
    })

    it('IT-REPA-06 success revalidates admin queue, the article page and the feed; failure revalidates nothing', async () => {
        expect(await deleteArticle({ articleId: ID })).toEqual({ ok: true })
        expect(vi.mocked(revalidatePath).mock.calls.map((c) => c.join('|'))).toEqual([
            '/[locale]/admin/reports|page', '/[locale]/a/[slug]|page', '/[locale]|page',
        ])
        vi.mocked(revalidatePath).mockClear()
        sb.on('rpc:admin_delete_article', { error: { message: 'x' } })
        await deleteArticle({ articleId: ID })
        expect(revalidatePath).not.toHaveBeenCalled()
    })

    it('IT-REPA-07 moderator (not admin) deleting -> forbidden from the RPC', async () => {
        sb.on('rpc:admin_delete_article', { error: { message: 'admin only', code: '42501' } })
        expect(await deleteArticle({ articleId: ID })).toEqual({ ok: false, error: 'forbidden' })
    })

    it('IT-REPA-08 fetchArticleContent: guard first, then only the content RPC; content null when absent; errors mapped', async () => {
        sb.on('rpc:admin_report_article_content', { data: { content: { type: 'doc' } } })
        expect(await fetchArticleContent(ID)).toEqual({ ok: true, content: { type: 'doc' } })
        expect(args('admin_report_article_content')).toEqual({ p_article: ID })
        sb.reset(); expect(await fetchArticleContent(ID)).toEqual({ ok: true, content: null })
        sb.on('rpc:admin_report_article_content', { error: { message: 'article_not_found' } })
        expect(await fetchArticleContent(ID)).toEqual({ ok: false, error: 'not_found' })
        expect(revalidatePath).not.toHaveBeenCalled()
    })

    // Same ordering issue as support (F-NEW-34): arguments are validated before the guard
    it.fails('IT-REPA-09 non-staff gets notFound even for a malformed id', async () => {
        h.requireModerator.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
        await expect(resolveReports({ articleId: 'not-a-uuid', action: 'hide' })).rejects.toThrow('NEXT_NOT_FOUND')
    })
    it('IT-REPA-10 fetchArticleContent already guards first (the model to copy)', async () => {
        h.requireModerator.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
        await expect(fetchArticleContent('not-a-uuid')).rejects.toThrow('NEXT_NOT_FOUND')
    })
})
