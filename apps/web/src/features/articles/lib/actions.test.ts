// Place at apps/web/src/features/articles/lib/actions.test.ts  P0/P1
// Self-contained: mocks the session, the Supabase server client and next/navigation locally.
// i18n dictionaries, makeSlug, docToPlainText and MAX_BOOKS_PER_ARTICLE are the real ones.
//
// rev 4 — changes vs rev 3:
//   * `.fails` removed (bugs fixed in the action): IT-ART-15, IT-ART-54 (x2), IT-ART-56, IT-ART-57.
//   * NEW IT-ART-63..68: inline filename whitelist, depth limit, report reason surrogate cut,
//     input caps (moods / bookIds), legacy lang.source null, owned must be === true for drafts too.
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest'

const h = vi.hoisted(() => ({
    uid: vi.fn(),
    rpc: vi.fn(),
    from: vi.fn(),
    tables: {} as Record<string, { data: unknown; error?: { message: string } }>,
    builders: [] as { table: string; eq: ReturnType<typeof vi.fn>; is: ReturnType<typeof vi.fn> }[],
    rpcResult: {} as Record<string, { data?: unknown; error?: { code?: string; message: string } | null }>,
}))

vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: h.uid }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: h.from, rpc: h.rpc }) }))
vi.mock('next/navigation', () => ({ redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`) } }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))

import { revalidatePath, revalidateTag } from 'next/cache'
import { getT } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'
import { MAX_BOOKS_PER_ARTICLE } from '@/features/books/lib/shops'
import { saveArticle, deleteDraft, deleteArticle, reportArticle, type SaveInput } from './actions'

const t = getT('th').articles
const bt = getBooksDict('th')
const URL_BASE = 'https://test.supabase.co'
const UID = 'uid-1'
const SLUG_RE = /^[a-z0-9\u0E00-\u0E7F]+(-[a-z0-9\u0E00-\u0E7F]+)*$/ // DB CHECK on articles.slug (≤ 80)
const LONE_HIGH_SURROGATE_AT_END = /[\uD800-\uDBFF]$/

// fixed UUIDs (the action rejects anything that is not a UUID)
const ART = '11111111-1111-4111-8111-111111111111'
const CLIP = '22222222-2222-4222-8222-222222222222'
const GHOST_CLIP = '44444444-4444-4444-8444-444444444444'
const BK = (i: number) => `33333333-3333-4333-8333-${String(i).padStart(12, '0')}`

const doc = (...paras: string[]) => JSON.stringify({
    type: 'doc',
    content: paras.map((s) => ({ type: 'paragraph', content: s ? [{ type: 'text', text: s }] : [] })),
})
const input = (o: Partial<SaveInput> = {}): SaveInput => ({
    mode: 'draft', locale: 'th', title: 'ชื่อเรื่อง', doc: doc('สวัสดีชาวโลก hello'), categorySlug: 'essay',
    bookIds: [], clipId: '', moods: ['calm'], lang: { lang: 'th', source: 'auto' }, owned: true, ...o,
})
const calls = (name: string) => h.rpc.mock.calls.filter((c) => c[0] === name)
const article = (name = 'create_article') => calls(name)[0][1].p_article as Record<string, unknown>
/** run an action that is expected to redirect; returns the NEXT_REDIRECT message */
const redirectOf = async (p: Promise<unknown>) => {
    const r = await p.catch((e) => e)
    expect(r).toBeInstanceOf(Error)
    return (r as Error).message
}

beforeAll(() => { process.env.NEXT_PUBLIC_SUPABASE_URL = URL_BASE })

beforeEach(() => {
    h.uid.mockReset().mockResolvedValue(UID)
    h.tables = {}
    h.builders = []
    h.rpcResult = {
        create_article: { data: 'art-1', error: null }, update_article: { data: 'my-slug', error: null },
        set_article_books: { data: null, error: null }, delete_article: { data: true, error: null },
        report_article: { data: 'ok', error: null },
    }
    h.rpc.mockReset().mockImplementation(async (name: string) => h.rpcResult[name] ?? { data: null, error: null })
    h.from.mockReset().mockImplementation((table: string) => {
        const b = { table, eq: vi.fn(), is: vi.fn(), select: vi.fn(), maybeSingle: vi.fn(async () => h.tables[table] ?? { data: null }) }
        b.eq.mockReturnValue(b); b.is.mockReturnValue(b); b.select.mockReturnValue(b)
        h.builders.push(b)
        return b
    })
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('saveArticle: guards before any DB call', () => {
    it('IT-ART-01 not logged in -> errLogin, nothing sent', async () => {
        h.uid.mockResolvedValue(null)
        expect(await saveArticle(input())).toEqual({ ok: false, error: t.errLogin })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-02 doc over 450,000 bytes -> errTooLarge; exactly 450,000 passes the size check', async () => {
        expect(await saveArticle(input({ doc: 'x'.repeat(450_001) }))).toEqual({ ok: false, error: t.errTooLarge })
        expect(await saveArticle(input({ doc: 'x'.repeat(450_000) }))).toEqual({ ok: false, error: t.errSave }) // fails at JSON.parse
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-03 size is measured in bytes (Thai = 3 bytes/char), not characters', async () => {
        expect(await saveArticle(input({ doc: 'ก'.repeat(150_001) }))).toEqual({ ok: false, error: t.errTooLarge }) // 450,003 B
        expect(await saveArticle(input({ doc: 'ก'.repeat(150_000) }))).toEqual({ ok: false, error: t.errSave })     // 450,000 B -> passes size, dies at parse
    })
    it.each([['not json', '{{{'], ['array root', '[]'], ['wrong type', '{"type":"x"}'], ['null', 'null'], ['non-string', 123 as never]])(
        'IT-ART-04 malformed doc (%s) -> error, nothing sent', async (_n, d) => {
            const r = await saveArticle(input({ doc: d }))
            expect(r.ok).toBe(false)
            expect(h.rpc).not.toHaveBeenCalled()
        })
    it.each([
        ['data URL', 'data:image/png;base64,AAAA'],
        ['external URL', 'https://evil.example/x.png'],
        ["someone else's inline folder", `${URL_BASE}/storage/v1/object/public/article-covers/other-user/inline/a.png`],
        ['sibling uid sharing a prefix', `${URL_BASE}/storage/v1/object/public/article-covers/${UID}0/inline/a.png`],
        ['author folder but not /inline/', `${URL_BASE}/storage/v1/object/public/article-covers/${UID}/a.png`],
        ['empty string', ''],
        ['non-string src', 42 as never],
    ])('IT-ART-05 figure with %s -> errImage', async (_n, src) => {
        const d = JSON.stringify({ type: 'doc', content: [{ type: 'figure', attrs: { src } }] })
        expect(await saveArticle(input({ doc: d }))).toEqual({ ok: false, error: t.errImage })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-06 figure inside the author\'s own inline folder, or with src null, is accepted (also when nested)', async () => {
        const own = `${URL_BASE}/storage/v1/object/public/article-covers/${UID}/inline/a.webp`
        const d = JSON.stringify({ type: 'doc', content: [{ type: 'blockquote', content: [{ type: 'figure', attrs: { src: own } }, { type: 'figure', attrs: { src: null } }] }] })
        expect((await saveArticle(input({ doc: d }))).ok).toBe(true)
    })
    it('IT-ART-07 nested foreign image is found too', async () => {
        const d = JSON.stringify({ type: 'doc', content: [{ type: 'blockquote', content: [{ type: 'figure', attrs: { src: 'https://evil.example/x.png' } }] }] })
        expect(await saveArticle(input({ doc: d }))).toEqual({ ok: false, error: t.errImage })
    })
})

describe('saveArticle: validation', () => {
    it.each([['empty', ''], ['spaces', '   \t ']])('IT-ART-08 %s title -> errTitle', async (_n, title) => {
        expect(await saveArticle(input({ title }))).toEqual({ ok: false, error: t.errTitle })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-09 missing category -> errCategory', async () => {
        expect(await saveArticle(input({ categorySlug: '' }))).toEqual({ ok: false, error: t.errCategory })
    })
    it('IT-ART-10 title is trimmed and capped at 150', async () => {
        await saveArticle(input({ title: `  ${'ก'.repeat(200)}  ` }))
        expect(article().title).toBe('ก'.repeat(150))
    })
    it('IT-ART-11 publish rules: empty content / not owned / no mood', async () => {
        const pub = (o: Partial<SaveInput>) => saveArticle(input({ mode: 'publish', ...o }))
        expect(await pub({ doc: doc('   ') })).toEqual({ ok: false, error: t.errEmpty })
        expect(await pub({ owned: false })).toEqual({ ok: false, error: t.errOwnership })
        expect(await pub({ moods: [] })).toEqual({ ok: false, error: t.errMood })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-12 the same gaps are allowed for a draft', async () => {
        const r = await saveArticle(input({ doc: doc(''), owned: false, moods: [] }))
        expect(r.ok).toBe(true)
        expect(article()).toMatchObject({ status: 'draft', ownership_confirmed_at: null })
    })
    it('IT-ART-13 books: more than the max -> error; duplicates are collapsed first', async () => {
        const ids = Array.from({ length: MAX_BOOKS_PER_ARTICLE + 1 }, (_, i) => BK(i))
        expect(await saveArticle(input({ bookIds: ids }))).toEqual({ ok: false, error: bt.errArticleLimit(MAX_BOOKS_PER_ARTICLE) })
        expect(h.rpc).not.toHaveBeenCalled()
        const dup = ids.slice(0, MAX_BOOKS_PER_ARTICLE).flatMap((x) => [x, x]) // 2x each, still only MAX unique
        const r = await saveArticle(input({ bookIds: dup }))
        expect(r.ok).toBe(true)
        expect(calls('set_article_books')[0][1]).toEqual({ p_article: 'art-1', p_book_ids: ids.slice(0, MAX_BOOKS_PER_ARTICLE) })
        expect(calls('create_article')[0][1].p_book_id).toBe(ids[0])
    })
    it('IT-ART-14 moods are de-duplicated, capped at 3, order kept (first = primary)', async () => {
        await saveArticle(input({ moods: ['calm', 'joy', 'calm', 'sad', 'warm'] }))
        expect(calls('create_article')[0][1].p_mood_slugs).toEqual(['calm', 'joy', 'sad'])
    })
    it('IT-ART-15 (F-31) a title cut at 150 must not end with half of an emoji (lone surrogate is rejected by Postgres)', async () => {
        await saveArticle(input({ title: 'a'.repeat(149) + '😀' }))
        expect(String(article().title)).not.toMatch(LONE_HIGH_SURROGATE_AT_END)
    })
})

describe('saveArticle: derived fields', () => {
    it.each([[1, 1], [200, 1], [201, 2], [400, 2], [401, 3]])('IT-ART-16 %i words -> %i minute(s)', async (words, minutes) => {
        await saveArticle(input({ doc: doc('word '.repeat(words).trim()) }))
        expect(article()).toMatchObject({ word_count: words, reading_minutes: minutes })
    })
    it('IT-ART-17 empty content still gets word_count >= 1 and reading_minutes >= 1', async () => {
        await saveArticle(input({ doc: doc('') }))
        expect(article()).toMatchObject({ word_count: 1, reading_minutes: 1 })
    })
    it('IT-ART-18 excerpt = first non-empty line, at most 160 chars', async () => {
        await saveArticle(input({ doc: doc('', 'second line') }))
        expect(article().excerpt).toBe('second line')
        h.rpc.mockClear()
        await saveArticle(input({ doc: doc('ก'.repeat(500)) }))
        expect(String(article().excerpt)).toHaveLength(160)
    })
    it('IT-ART-19 language and its source are passed through; visibility is always public', async () => {
        await saveArticle(input({ lang: { lang: 'en', source: 'author' } }))
        expect(article()).toMatchObject({ lang: 'en', lang_source: 'author', visibility: 'public' })
    })
    it('IT-ART-20 owned=true sets ownership_confirmed_at to an ISO timestamp', async () => {
        await saveArticle(input({ owned: true }))
        expect(String(article().ownership_confirmed_at)).toMatch(/^\d{4}-\d\d-\d\dT/)
    })
})

describe('saveArticle: cover', () => {
    const own = (f: string) => `${URL_BASE}/storage/v1/object/public/article-covers/${UID}/${f}`
    it.each([['webp', 'abc.webp'], ['jpg', 'a-b_c.JPG'], ['png', 'x.png'], ['jpeg', 'x.jpeg']])('IT-ART-21 own %s cover is kept', async (_n, f) => {
        await saveArticle(input({ coverUrl: own(f) }))
        expect(article().cover_path).toBe(own(f))
    })
    it.each([
        ['external', 'https://evil.example/a.webp'],
        ["other user's folder", `${URL_BASE}/storage/v1/object/public/article-covers/other/a.webp`],
        ['wrong extension', own('a.gif')], ['path traversal', own('../a.webp')], ['subfolder', own('inline/a.webp')],
        ['empty', ''], ['non-string', 5 as never],
    ])('IT-ART-22 %s cover -> cover_path null', async (_n, coverUrl) => {
        await saveArticle(input({ coverUrl }))
        expect(article().cover_path).toBeNull()
    })
})

describe('saveArticle: custom hook', () => {
    const withClip = (o: Partial<SaveInput>) => {
        h.tables.music_clips = { data: { track: { duration_sec: 200 } } }
        return saveArticle(input({ clipId: CLIP, ...o }))
    }
    it('IT-ART-23 valid hook inside the track is stored', async () => {
        await withClip({ hookStartMs: 10_000, hookEndMs: 30_000 })
        expect(article()).toMatchObject({ music_clip_id: CLIP, hook_start_ms: 10_000, hook_end_ms: 30_000 })
    })
    it.each([
        ['shorter than 3s', 0, 2_999, false], ['exactly 3s is allowed', 0, 3_000, true], ['exactly 120s is allowed', 0, 120_000, true],
        ['longer than 120s', 0, 120_001, false], ['negative start', -1, 5_000, false], ['beyond track end', 190_000, 200_001, false],
        ['end == track end is allowed', 197_000, 200_000, true], ['non-integer', 0.5, 5_000, false],
        ['start after end', 9_000, 5_000, false],
    ])('IT-ART-24 hook %s', async (_n, s, e, ok) => {
        await withClip({ hookStartMs: s, hookEndMs: e })
        expect(article().hook_start_ms).toBe(ok ? s : null)
        expect(article().hook_end_ms).toBe(ok ? e : null)
    })
    it('IT-ART-25 hook without a selected clip, or with an unknown clip, is dropped', async () => {
        await saveArticle(input({ clipId: '', hookStartMs: 0, hookEndMs: 5_000 }))
        expect(article().hook_start_ms).toBeNull()
        expect(h.from).not.toHaveBeenCalled()
        h.rpc.mockClear()
        await saveArticle(input({ clipId: GHOST_CLIP, hookStartMs: 0, hookEndMs: 5_000 })) // no row for the clip
        expect(article().hook_start_ms).toBeNull()
    })
    it('IT-ART-26 non-numeric hook values are dropped', async () => {
        await withClip({ hookStartMs: '0' as never, hookEndMs: null })
        expect(article().hook_start_ms).toBeNull()
    })
})

describe('saveArticle: create', () => {
    it('IT-ART-27 draft create returns id and slug without redirect', async () => {
        const r = await saveArticle(input())
        expect(r).toMatchObject({ ok: true, id: 'art-1' })
        expect(r.ok && r.slug).toBeTruthy()
        expect(article().slug).toBe(r.ok && r.slug)
    })
    it('IT-ART-28 slug collision (23505) is retried with a NEW slug each time, then succeeds', async () => {
        let n = 0
        h.rpc.mockImplementation(async (name: string) => {
            if (name === 'create_article' && n++ < 2) return { data: null, error: { code: '23505', message: 'dup' } }
            return h.rpcResult[name] ?? { data: null, error: null }
        })
        expect((await saveArticle(input())).ok).toBe(true)
        const slugs = calls('create_article').map((c) => c[1].p_article.slug)
        expect(slugs).toHaveLength(3)
        expect(new Set(slugs).size).toBe(3) // retrying with the same slug could never succeed
    })
    it('IT-ART-29 gives up after 3 slug collisions -> errSave', async () => {
        h.rpcResult.create_article = { data: null, error: { code: '23505', message: 'dup' } }
        expect(await saveArticle(input())).toEqual({ ok: false, error: t.errSave })
        expect(calls('create_article')).toHaveLength(3)
        expect(calls('set_article_books')).toHaveLength(0)
    })
    it('IT-ART-30 any other DB error stops immediately (no retry)', async () => {
        h.rpcResult.create_article = { data: null, error: { code: 'XX000', message: 'boom' } }
        expect(await saveArticle(input())).toEqual({ ok: false, error: t.errSave })
        expect(calls('create_article')).toHaveLength(1)
    })
    it.each([
        ['42501', 'x', 'errLogin'], ['23514', 'x', 'errTooLarge'], ['P0001', 'invalid_media: cover', 'errImage'],
        ['P0001', 'category_not_found', 'errCategory'], ['P0001', 'book_not_found', 'errBook'],
        ['P0001', 'ownership_required', 'errOwnership'], ['P0001', 'empty_content', 'errEmpty'], ['P0001', 'unknown', 'errSave'],
    ] as const)('IT-ART-31 DB error %s "%s" -> %s', async (c, message, key) => {
        h.rpcResult.create_article = { data: null, error: { code: c, message } }
        expect(await saveArticle(input())).toEqual({ ok: false, error: t[key] })
    })
    it('IT-ART-32 publishing a new article redirects to /<locale>/a/<percent-encoded slug>', async () => {
        // NB: build every expectation AFTER the action has run
        const m1 = await redirectOf(saveArticle(input({ mode: 'publish', locale: 'en' })))
        expect(m1).toBe(`NEXT_REDIRECT /en/a/${encodeURIComponent(String(calls('create_article')[0][1].p_article.slug))}`)

        const m2 = await redirectOf(saveArticle(input({ mode: 'publish', title: 'ทดสอบ' })))
        expect(m2).toBe(`NEXT_REDIRECT /th/a/${encodeURIComponent(String(calls('create_article')[1][1].p_article.slug))}`)
        expect(m2).not.toMatch(/[\u0E00-\u0E7F]/) // Thai slug must be percent-encoded in the URL
    })
})

describe('saveArticle: update (IDOR / state)', () => {
    it('IT-ART-33 status lookup is scoped to the author and to non-deleted rows', async () => {
        h.tables.articles = { data: { status: 'draft' } }
        await saveArticle(input({ id: ART }))
        const b = h.builders.find((x) => x.table === 'articles')!
        expect(b.eq).toHaveBeenCalledWith('id', ART)
        expect(b.eq).toHaveBeenCalledWith('author_id', UID)
        expect(b.is).toHaveBeenCalledWith('deleted_at', null)
    })
    it('IT-ART-34 update uses update_article with the id and returns its slug', async () => {
        h.tables.articles = { data: { status: 'draft' } }
        const r = await saveArticle(input({ id: ART }))
        expect(calls('update_article')[0][1]).toMatchObject({ p_id: ART, p_category_slug: 'essay' })
        expect(calls('create_article')).toHaveLength(0)
        expect(r).toEqual({ ok: true, slug: 'my-slug', id: ART })
    })
    it("IT-ART-35 someone else's / missing article: status unknown -> treated as draft, DB (RPC) is the authority", async () => {
        h.tables.articles = { data: null }
        h.rpcResult.update_article = { data: null, error: { code: '42501', message: 'forbidden' } }
        expect(await saveArticle(input({ id: ART }))).toEqual({ ok: false, error: t.errLogin })
        // NB: the user sees "please log in" for a forbidden/missing article (UX note F-NEW-06)
    })
    it('IT-ART-36 editing a published article keeps it published (even when mode is draft) and re-checks publish rules', async () => {
        h.tables.articles = { data: { status: 'published' } }
        await saveArticle(input({ id: ART, mode: 'draft' }))
        expect(article('update_article').status).toBe('published')
        h.rpc.mockClear()
        expect(await saveArticle(input({ id: ART, mode: 'update', owned: false }))).toEqual({ ok: false, error: t.errOwnership })
        expect(await saveArticle(input({ id: ART, mode: 'update', moods: [] }))).toEqual({ ok: false, error: t.errMood })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-37 updating a live article does not redirect', async () => {
        h.tables.articles = { data: { status: 'published' } }
        expect((await saveArticle(input({ id: ART, mode: 'publish' }))).ok).toBe(true)
    })
    it('IT-ART-38 publishing an existing draft redirects', async () => {
        h.tables.articles = { data: { status: 'draft' } }
        expect(await redirectOf(saveArticle(input({ id: ART, mode: 'publish' })))).toBe('NEXT_REDIRECT /th/a/my-slug')
    })
})

describe('saveArticle: attaching books', () => {
    it.each([
        ['book_not_found', bt.errBookMissing], ['too_many_books', bt.errArticleLimit(MAX_BOOKS_PER_ARTICLE)], ['other', t.errSave],
    ])('IT-ART-39 set_article_books error "%s" is mapped', async (message, want) => {
        h.rpcResult.set_article_books = { data: null, error: { message } }
        expect(await saveArticle(input({ bookIds: [BK(1)] }))).toEqual({ ok: false, error: want, id: 'art-1' })
    })
})

describe('deleteDraft / deleteArticle', () => {
    it('IT-ART-40 not logged in -> { ok: false } and no RPC', async () => {
        h.uid.mockResolvedValue(null)
        expect(await deleteDraft('x')).toEqual({ ok: false })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it.each([[''], [undefined], [null], [123]])('IT-ART-41 invalid id %j -> { ok: false } and no RPC', async (id) => {
        expect(await deleteArticle(id as never)).toEqual({ ok: false })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-42 deleteDraft is limited to drafts, deleteArticle is not', async () => {
        await deleteDraft('a1')
        await deleteArticle('a2')
        expect(calls('delete_article')[0][1]).toEqual({ p_id: 'a1', p_only_draft: true })
        expect(calls('delete_article')[1][1]).toEqual({ p_id: 'a2', p_only_draft: false })
    })
    it('IT-ART-43 ok only when the RPC returns exactly true; errors and false -> { ok: false }', async () => {
        expect(await deleteArticle('a')).toEqual({ ok: true })
        h.rpcResult.delete_article = { data: false, error: null }
        expect(await deleteArticle('a')).toEqual({ ok: false })
        h.rpcResult.delete_article = { data: 'true', error: null }
        expect(await deleteArticle('a')).toEqual({ ok: false })
        h.rpcResult.delete_article = { data: null, error: { message: 'x' } }
        expect(await deleteArticle('a')).toEqual({ ok: false })
    })
})

describe('reportArticle', () => {
    it('IT-ART-44 ok', async () => {
        expect(await reportArticle(ART, 1, 'why')).toEqual({ ok: true })
        expect(calls('report_article')[0][1]).toEqual({ p_article_id: ART, p_topic_id: 1, p_reason: 'why' })
    })
    it('IT-ART-45 missing reason is sent as null', async () => {
        await reportArticle(ART, 1)
        expect(calls('report_article')[0][1].p_reason).toBeNull()
    })
    it.each(['login', 'not_found', 'own', 'bad_topic', 'rate_limited', 'duplicate'])('IT-ART-46 RPC result "%s" is returned as the code', async (c) => {
        h.rpcResult.report_article = { data: c, error: null }
        expect(await reportArticle(ART, 1)).toEqual({ ok: false, code: c })
    })
    it('IT-ART-47 RPC error -> code "error"', async () => {
        h.rpcResult.report_article = { data: null, error: { message: 'x' } }
        expect(await reportArticle(ART, 1)).toEqual({ ok: false, code: 'error' })
    })
    it.each([['not a uuid', 'a', 1], ['float topic', ART, 1.5], ['zero topic', ART, 0], ['string topic', ART, '1']])(
        'IT-ART-48 %s -> rejected before the RPC', async (_n, id, topic) => {
            expect((await reportArticle(id as string, topic as number)).ok).toBe(false)
            expect(h.rpc).not.toHaveBeenCalled()
        })
    it('IT-ART-48b unknown RPC result -> "error"; long reason is cut to 500', async () => {
        h.rpcResult.report_article = { data: 'weird', error: null }
        expect(await reportArticle(ART, 1, 'x'.repeat(10_000))).toEqual({ ok: false, code: 'error' })
        expect(String(calls('report_article')[0][1].p_reason)).toHaveLength(500)
    })
    it('IT-ART-48c createClient/RPC throwing is caught -> code "error"', async () => {
        h.rpc.mockRejectedValueOnce(new Error('net'))
        expect(await reportArticle(ART, 1)).toEqual({ ok: false, code: 'error' })
    })
})

describe('saveArticle: slug shape (real makeSlug, must satisfy DB CHECK, ≤ 80)', () => {
    it.each([
        ['thai', 'ทดสอบระบบ'], ['mixed', 'รีวิว iPhone 16 Pro!!'], ['emoji only', '😀😀😀'], ['punctuation only', '!!!???'],
        ['150 Thai chars', 'ก'.repeat(150)], ['NFD latin', 'Cafe\u0301 au lait'], ['thai tone marks', 'น้ำ ปี่ กิน'],
    ])('IT-ART-49 title %s -> slug is non-empty, matches DB regex, ≤ 80', async (_n, title) => {
        // red here = bug in makeSlug (see UT-SLUG-02/06/08/09), not in the action
        await saveArticle(input({ title }))
        const slug = String(article().slug)
        expect(slug).toMatch(SLUG_RE)
        expect(slug.length).toBeLessThanOrEqual(80)
        expect(slug).toBe(slug.normalize('NFC'))
    })
})

describe('saveArticle: books sanitising and partial failure', () => {
    it('IT-ART-50 bookIds undefined is treated as []; a non-uuid / non-string item rejects the whole input', async () => {
        await saveArticle(input({ bookIds: undefined as never }))
        expect(calls('set_article_books')[0][1].p_book_ids).toEqual([])
        h.rpc.mockClear()
        const r = await saveArticle(input({ bookIds: [BK(1), 1, null] as never }))
        expect(r).toEqual({ ok: false, error: t.errSave })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-51 editing and removing every book sends [] and a null primary book', async () => {
        h.tables.articles = { data: { status: 'draft' } }
        await saveArticle(input({ id: ART, bookIds: [] }))
        expect(calls('update_article')[0][1].p_book_id).toBeNull()
        expect(calls('set_article_books')[0][1]).toEqual({ p_article: ART, p_book_ids: [] })
    })
    it('IT-ART-52 (F-NEW-03) set_article_books fails after create: the error carries the saved id', async () => {
        h.rpcResult.set_article_books = { data: null, error: { message: 'book_not_found' } }
        expect(await saveArticle(input({ bookIds: [BK(1)] }))).toEqual({ ok: false, error: bt.errBookMissing, id: 'art-1' })
        expect(calls('create_article')).toHaveLength(1)
    })
})

describe('saveArticle: malformed client input (F-NEW-02, fixed)', () => {
    for (const [label, patch] of [
        ['title is not a string', { title: 5 as never }],
        ['lang is missing', { lang: undefined as never }],
        ['publish with moods = null', { mode: 'publish', moods: null as never }],
    ] as const) {
        it(`IT-ART-55 ${label} -> { ok:false }, not an unhandled TypeError`, async () => {
            await expect(saveArticle(input(patch as Partial<SaveInput>))).resolves.toMatchObject({ ok: false })
            expect(h.rpc).not.toHaveBeenCalled()
        })
    }
})

describe('saveArticle: input validation (rev 3)', () => {
    it.each([
        ['id not uuid', { id: 'x' }], ['clipId not uuid', { clipId: 'abc' }], ['category slug bad', { categorySlug: 'Bad_Slug' }],
        ['mood slug bad', { moods: ['<script>'] }], ['lang too long', { lang: { lang: 'x'.repeat(500), source: 'auto' } }],
        ['mode unknown', { mode: 'hack' as never }], ['bookId not uuid', { bookIds: ['x'] }],
    ])('IT-ART-60 %s -> errSave, nothing sent', async (_n, patch) => {
        expect(await saveArticle(input(patch as Partial<SaveInput>))).toEqual({ ok: false, error: t.errSave })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-61 owned must be exactly true (string "false" does not confirm ownership)', async () => {
        expect(await saveArticle(input({ mode: 'publish', owned: 'false' as never }))).toEqual({ ok: false, error: t.errOwnership })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-62 hostile locale never reaches the redirect path', async () => {
        const msg = await redirectOf(saveArticle(input({ mode: 'publish', locale: '//evil.com' as never })))
        expect(msg).toMatch(/^NEXT_REDIRECT \/th\/a\//)
    })
})

describe('saveArticle: rev 4 hardening', () => {
    const inline = (rest: string) => `${URL_BASE}/storage/v1/object/public/article-covers/${UID}/inline/${rest}`
    const fig = (src: string) => JSON.stringify({ type: 'doc', content: [{ type: 'figure', attrs: { src } }] })

    it.each(['abc123.webp', 'a-b_c.d.png', 'A.JPG'])('IT-ART-63a inline filename %s is accepted', async (f) => {
        expect((await saveArticle(input({ doc: fig(inline(f)) }))).ok).toBe(true)
    })
    it.each(['', '..', '.png', 'a.', 'a..png', 'a b.png', 'a+b.png', 'a%2eb.png', 'a/b.png', 'a\\b.png', 'a?x.png', 'a#x.png', 'ก.png'])(
        'IT-ART-63b inline filename %j is rejected', async (f) => {
            expect(await saveArticle(input({ doc: fig(inline(f)) }))).toEqual({ ok: false, error: t.errImage })
            expect(h.rpc).not.toHaveBeenCalled()
        })
    it.each([
        ['literal ../', inline('../../other-user/inline/a.png')],
        ['encoded %2e%2e', inline('%2e%2e/%2e%2e/other-user/inline/a.png')],
    ])('IT-ART-54 (F-NEW-01) inline image src with %s escaping the author\'s folder is rejected', async (_n, src) => {
        expect(await saveArticle(input({ doc: fig(src) }))).toEqual({ ok: false, error: t.errImage })
        expect(h.rpc).not.toHaveBeenCalled()
    })

    const nest = (n: number) => {
        let node: unknown = { type: 'paragraph', content: [{ type: 'text', text: 'x' }] }
        for (let i = 0; i < n; i++) node = { type: 'blockquote', content: [node] }
        return JSON.stringify({ type: 'doc', content: [node] })
    }
    it('IT-ART-64 depth limit: 90 nested blockquotes ok, 110 rejected (limit 200 levels, object+array each count)', async () => {
        expect((await saveArticle(input({ doc: nest(90) }))).ok).toBe(true)
        h.rpc.mockClear()
        expect(await saveArticle(input({ doc: nest(110) }))).toEqual({ ok: false, error: t.errSave })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-57 (F-NEW-05) a deeply nested doc (≈ 420 KB, depth 30k) is rejected cleanly instead of overflowing the stack', async () => {
        const depth = 30_000
        const deep = '{"type":"doc","content":[' + '{"content":['.repeat(depth) + ']}'.repeat(depth) + ']}'
        expect(Buffer.byteLength(deep)).toBeLessThan(450_000)
        await expect(saveArticle(input({ doc: deep }))).resolves.toMatchObject({ ok: false })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it('IT-ART-56 (F-NEW-04) excerpt cut at 160 must not end with half of an emoji', async () => {
        await saveArticle(input({ doc: doc('a'.repeat(159) + '😀') }))
        expect(String(article().excerpt)).not.toMatch(LONE_HIGH_SURROGATE_AT_END)
    })

    it('IT-ART-65 report reason cut at 500 leaves no lone surrogate', async () => {
        await reportArticle(ART, 1, 'a'.repeat(499) + '😀')
        expect(String(calls('report_article')[0][1].p_reason)).not.toMatch(LONE_HIGH_SURROGATE_AT_END)
    })
    it('IT-ART-66 whitespace-only reason is sent as null', async () => {
        await reportArticle(ART, 1, '   ')
        expect(calls('report_article')[0][1].p_reason).toBeNull()
    })
    it.each([
        ['21 moods', { moods: Array.from({ length: 21 }, () => 'calm') }],
        ['51 bookIds', { bookIds: Array.from({ length: 51 }, (_, i) => BK(i)) }],
        ['lang.source null (legacy row)', { lang: { lang: 'th', source: null as never } }],
    ])('IT-ART-67 %s -> errSave, nothing sent', async (_n, patch) => {
        expect(await saveArticle(input(patch as Partial<SaveInput>))).toEqual({ ok: false, error: t.errSave })
        expect(h.rpc).not.toHaveBeenCalled()
    })
    it.each([['string', 'yes'], ['number', 1], ['null', null]])('IT-ART-68 draft with owned=%s does not confirm ownership', async (_n, owned) => {
        await saveArticle(input({ owned: owned as never }))
        expect(article().ownership_confirmed_at).toBeNull()
    })
    it('IT-ART-69 status lookup fails -> errSave, nothing written (a live article must not fall back to draft)', async () => {
        h.tables.articles = { data: null, error: { message: 'timeout' } }
        expect(await saveArticle(input({ id: ART, mode: 'update' }))).toEqual({ ok: false, error: t.errSave })
        expect(h.rpc).not.toHaveBeenCalled()
    })
})

describe('saveArticle: pending decisions', () => {
    // หน้าที่อ่านบทความเป็น dynamic (อ่าน cookies) และไม่มี unstable_cache ของบทความ จึงไม่ต้อง revalidate
    it('IT-ART-58 (F-NEW-07) create/update/delete do not revalidate (article pages are dynamic)', async () => {
        await saveArticle(input())
        await saveArticle(input({ id: ART }))
        await deleteArticle(ART)
        expect(revalidatePath).not.toHaveBeenCalled()
        expect(revalidateTag).not.toHaveBeenCalled()
    })
})