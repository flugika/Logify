// apps/web/src/features/articles/lib/queries.test.ts   P0/P1   IT-ARTQ-01..14 (plan 15.2)
// Filters are asserted through the recorded query-builder calls (tests/mocks/supabase.ts `ops`), not just "was called".
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import {
    countArticlesByUser, getArticle, getArticlesByBook, getArticlesByUser, getFeed, getLibrary, getLibraryCounts,
    getMyArticle, getMyDraft, getMyDrafts, getReportTopics,
} from './queries'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, uid: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.sb.client }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: h.uid }))
// react.cache memoises per request in RSC only; pass through so each call really queries (IT-ARTQ-07 dedupe is in queries.cache.test.ts)
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))

let sb: SupabaseMock
const A = 'from:articles'
const DID = '44444444-4444-4444-8444-444444444444' // draft/article id
const BKID = '55555555-5555-4555-8555-555555555555' // book id
const LIVE = { status: 'published', visibility: 'public' }
const select = (key: string) => String(sb.ops(key).find((o) => o[0] === 'select')?.[1] ?? '')
const topLevelCols = (s: string) => { const out: string[] = []; let d = 0, cur = ''; for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = '' } else cur += ch } return [...out, cur.trim()] }
const loneSurrogate = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s)

const row = (o: Record<string, unknown> = {}) => ({
    id: 'a1', slug: 's', title: 't', lang: 'th', lang_mix: {}, excerpt: 'e', reading_minutes: 3, cover_path: null,
    published_at: '2026-11-01T00:00:00Z', like_count: 1, save_count: 2, share_count: 3, view_count: 4,
    music_clip_id: null, hook_start_ms: null, hook_end_ms: null, category: { slug: 'c' },
    article_moods: [], article_books: [], article_trend: { score: 0 }, music_clip: null,
    author: { id: 'u1', username: 'u' }, ...o,
})

beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.uid.mockReset(); h.uid.mockResolvedValue('u1')
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('getFeed: latest (IT-ARTQ-01/02)', () => {
    it('IT-ARTQ-01 only live rows, newest first, card columns (no full content, no author email)', async () => {
        sb.on(A, { data: [] })
        expect(await getFeed({ tab: 'latest' })).toEqual([])
        const ops = sb.ops(A)
        expect(ops).toContainEqual(['match', LIVE])
        expect(ops).toContainEqual(['is', 'deleted_at', null])
        expect(ops).toContainEqual(['order', 'published_at', { ascending: false }])
        expect(topLevelCols(select(A))).not.toContain('content')
        expect(select(A)).not.toMatch(/email/)
    })
    it.each([[0, 1], [-5, 1], [50, 50], [999, 200], [undefined, 200]])('IT-ARTQ-01 limit %j -> %j', async (limit, want) => {
        sb.on(A, { data: [] })
        await getFeed({ tab: 'latest', limit })
        expect(sb.ops(A)).toContainEqual(['limit', want])
    })
    it('IT-ARTQ-01 limit NaN is clamped to a finite number', async () => {
        sb.on(A, { data: [] })
        await getFeed({ tab: 'latest', limit: Number.NaN })
        const lim = sb.ops(A).find((o) => o[0] === 'limit')![1] as number
        expect(Number.isFinite(lim)).toBe(true)
    })
    it('IT-ARTQ-02 category -> inner join filter; lang -> eq; mood -> id lookup then inner join', async () => {
        sb.on(A, { data: [] }); sb.on('from:moods', { data: { id: 7 } })
        await getFeed({ tab: 'latest', category: 'poem', mood: 'calm', lang: 'th' })
        expect(select(A)).toContain('cat_filter:categories!inner(slug)')
        expect(select(A)).toContain('mood_filter:article_moods!inner(mood_id)')
        expect(sb.ops(A)).toContainEqual(['eq', 'cat_filter.slug', 'poem'])
        expect(sb.ops(A)).toContainEqual(['eq', 'mood_filter.mood_id', 7])
        expect(sb.ops(A)).toContainEqual(['eq', 'lang', 'th'])
        expect(sb.ops('from:moods')).toContainEqual(['eq', 'slug', 'calm'])
    })
    it('IT-ARTQ-02 unknown mood slug -> [] and the articles table is never queried', async () => {
        sb.on('from:moods', { data: null })
        expect(await getFeed({ tab: 'latest', mood: 'nope' })).toEqual([])
        expect(sb.allOps(A)).toHaveLength(0)
    })
    it('IT-ARTQ-01 DB error is thrown (page error boundary), not swallowed', async () => {
        sb.on(A, { error: { message: 'down' } })
        await expect(getFeed({ tab: 'latest' })).rejects.toMatchObject({ message: 'down' })
    })
})

describe('getFeed: following (IT-ARTQ-03)', () => {
    it('signed out -> [] without querying follows or articles', async () => {
        h.uid.mockResolvedValue(null)
        expect(await getFeed({ tab: 'following' })).toEqual([])
        expect(sb.allOps('from:follows')).toHaveLength(0); expect(sb.allOps(A)).toHaveLength(0)
    })
    it('follows nobody -> [] and no articles query', async () => {
        sb.on('from:follows', { data: [] })
        expect(await getFeed({ tab: 'following' })).toEqual([])
        expect(sb.allOps(A)).toHaveLength(0)
    })
    it('filters authors with in(author_id, followed ids), own follows only', async () => {
        sb.on('from:follows', { data: [{ following_id: 'x' }, { following_id: 'y' }] }); sb.on(A, { data: [] })
        await getFeed({ tab: 'following' })
        expect(sb.ops('from:follows')).toContainEqual(['eq', 'follower_id', 'u1'])
        expect(sb.ops(A)).toContainEqual(['in', 'author_id', ['x', 'y']])
    })
    // F-NEW-15: getForYou caps its id list at 100 because of URL length; following has no cap at all
    it('500 followed authors do not produce a 500-id URL filter', async () => {
        sb.on('from:follows', { data: Array.from({ length: 500 }, (_, i) => ({ following_id: `a${i}` })) }); sb.on(A, { data: [] })
        await getFeed({ tab: 'following' })
        const inOp = sb.ops(A).find((o) => o[0] === 'in')!
        expect((inOp[2] as string[]).length).toBeLessThanOrEqual(100)
    })
})

describe('getFeed: for you (IT-ARTQ-04)', () => {
    const rpc = (ids: string[]) => sb.on('rpc:feed_for_you', { data: ids.map((article_id) => ({ article_id })) })
    it('signed out -> trending fallback without calling feed_for_you', async () => {
        h.uid.mockResolvedValue(null); sb.on(A, { data: [] })
        await getFeed({ tab: 'foryou' })
        expect(sb.client.rpc).not.toHaveBeenCalled()
        expect(sb.ops(A)).toContainEqual(['order', 'article_trend(score)', { ascending: false, nullsFirst: false }])
    })
    it('RPC error (logged) and empty id list both fall back to trending', async () => {
        sb.on('rpc:feed_for_you', { error: { message: 'boom' } }); sb.on(A, { data: [] })
        await getFeed({ tab: 'foryou' })
        expect(console.error).toHaveBeenCalled()
        expect(sb.ops(A)).toContainEqual(['order', 'article_trend(score)', { ascending: false, nullsFirst: false }])
        sb.reset(); rpc([]); sb.on(A, { data: [] })
        await getFeed({ tab: 'foryou' })
        expect(sb.ops(A)).toContainEqual(['order', 'article_trend(score)', { ascending: false, nullsFirst: false }])
    })
    it('keeps the ranking order of the RPC, honours the limit, asks for live rows by id, passes lang', async () => {
        rpc(['b', 'a', 'c'])
        sb.on(A, { data: [row({ id: 'a' }), row({ id: 'c' }), row({ id: 'b' })] })
        const r = await getFeed({ tab: 'foryou', limit: 2, lang: 'en' })
        expect(r.map((x) => x.id)).toEqual(['b', 'a'])
        expect(sb.ops(A)).toContainEqual(['in', 'id', ['b', 'a', 'c']])
        expect(sb.ops(A)).toContainEqual(['match', LIVE])
        expect(sb.ops('rpc:feed_for_you').find((o) => o[0] === 'args')![1]).toEqual({ p_limit: 100, p_offset: 0, p_lang: 'en' })
    })
    it('unknown mood slug -> [] (does NOT fall back to trending)', async () => {
        rpc(['a']); sb.on('from:moods', { data: null })
        expect(await getFeed({ tab: 'foryou', mood: 'nope' })).toEqual([])
        expect(sb.allOps(A)).toHaveLength(0)
    })
})

describe('getFeed: trending (IT-ARTQ-05)', () => {
    it('orders by article_trend(score) in the DB, then newest; ties and null scores sorted in JS', async () => {
        sb.on(A, {
            data: [
                row({ id: 'old', published_at: '2026-01-01T00:00:00Z', article_trend: { score: 2 } }),
                row({ id: 'none', article_trend: null }),
                row({ id: 'new', published_at: '2026-02-01T00:00:00Z', article_trend: { score: 2 } }),
                row({ id: 'top', article_trend: { score: 9 } }),
            ],
        })
        const r = await getFeed({ tab: 'trending' })
        expect(r.map((x) => x.id)).toEqual(['top', 'new', 'old', 'none'])
        expect(sb.ops(A)).toContainEqual(['order', 'article_trend(score)', { ascending: false, nullsFirst: false }])
    })
    it('if PostgREST rejects the relation order: logs, retries without it with the full 200 pool, still sorted', async () => {
        sb.on(A, { error: { message: 'cannot order by relation' } })
        sb.on(A, { data: [row({ id: 'lo', article_trend: { score: 1 } }), row({ id: 'hi', article_trend: { score: 5 } })] })
        const r = await getFeed({ tab: 'trending', limit: 1 })
        expect(console.error).toHaveBeenCalled()
        expect(r.map((x) => x.id)).toEqual(['hi'])
        const second = sb.allOps(A)[1]
        expect(second).not.toContainEqual(['order', 'article_trend(score)', expect.anything()])
        expect(second).toContainEqual(['limit', 200])
    })
})

describe('toArticle mapping (IT-ARTQ-06)', () => {
    it('primary mood first, de-duplicated; first book by position; music mapped', async () => {
        sb.on(A, {
            data: [row({
                article_moods: [
                    { role: 'secondary', mood: { slug: 'calm' } }, { role: 'primary', mood: { slug: 'joy' } },
                    { role: 'secondary', mood: { slug: 'calm' } }, { role: 'secondary', mood: null },
                ],
                article_books: [{ position: 2, book_id: 'b2' }, { position: 0, book_id: 'b0' }],
                music_clip_id: 'c1', hook_start_ms: 0, hook_end_ms: 9000,
                music_clip: { track: { title: 'Song', artist: null } },
            })],
        })
        const [a] = await getFeed({ tab: 'latest' })
        expect(a.moods).toEqual(['joy', 'calm'])
        expect(a.book_id).toBe('b0')
        expect(a.music).toEqual({ title: 'Song', artist: null })
        expect(a.clip_id).toBe('c1'); expect(a.hook_start_ms).toBe(0); expect(a.hook_end_ms).toBe(9000)
    })
    it('missing relations / nulls get safe defaults', async () => {
        sb.on(A, { data: [{ id: 'z', slug: 's', title: 't', lang: 'th', published_at: 'p', author: { id: 'u' } }] })
        const [a] = await getFeed({ tab: 'latest' })
        expect(a).toMatchObject({
            lang_mix: {}, excerpt: '', category: '', moods: [], book_id: null, music: null, clip_id: null,
            hook_start_ms: null, hook_end_ms: null, like_count: 0, save_count: 0, share_count: 0, view_count: 0,
            reads_completed: 0, editors_pick: false, cover_path: null, content: { type: 'doc', content: [] },
        })
    })
})

describe('getArticle (IT-ARTQ-07)', () => {
    it('full content column is selected; only live rows; slug is NFC-normalised and URL-decoded', async () => {
        sb.on(A, { data: row({ content: { type: 'doc', content: [{ type: 'paragraph' }] } }) })
        const a = await getArticle(encodeURIComponent('เรื่อง-ทดสอบ'))
        expect(a!.content).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
        expect(topLevelCols(select(A))).toContain('content')
        expect(sb.ops(A)).toContainEqual(['match', LIVE]); expect(sb.ops(A)).toContainEqual(['is', 'deleted_at', null])
        expect(sb.ops(A)).toContainEqual(['eq', 'slug', 'เรื่อง-ทดสอบ'])
        await getArticle('cafe\u0301')
        expect(sb.ops(A)).toContainEqual(['eq', 'slug', 'caf\u00e9'])
    })
    it('a malformed % escape does not throw; no row -> null', async () => {
        await expect(getArticle('%E0%A4%A')).resolves.toBeNull()
        expect(sb.ops(A)).toContainEqual(['eq', 'slug', '%E0%A4%A'])
    })
    it('DB error is thrown', async () => {
        sb.on(A, { error: { message: 'x' } })
        await expect(getArticle('s')).rejects.toMatchObject({ message: 'x' })
    })
})

describe('getArticlesByUser (IT-ARTQ-08)', () => {
    it('inner join on author.username, live rows, limit capped at 200', async () => {
        sb.on(A, { data: [] })
        await getArticlesByUser('alice', 999)
        expect(select(A)).toContain('author:users!author_id!inner(')
        expect(sb.ops(A)).toContainEqual(['eq', 'author.username', 'alice'])
        expect(sb.ops(A)).toContainEqual(['match', LIVE])
        expect(sb.ops(A)).toContainEqual(['limit', 200])
        await getArticlesByUser('alice')
        expect(sb.ops(A)).toContainEqual(['limit', 200])
    })
    // F-NEW-18 (confirm with the account-deletion process first: if deleting a user hides their articles, this is moot)
    it('articles of a soft-deleted author are filtered', async () => {
        sb.on(A, { data: [] })
        await getArticlesByUser('alice')
        expect(sb.ops(A)).toContainEqual(['is', 'author.deleted_at', null])
    })
    it('IT-ARTQ-08 / F-NEW-16: the story count is a head count query, not capped at 200', async () => {
        sb.on(A, { count: 201 })
        expect(await countArticlesByUser('alice')).toBe(201)
        expect(sb.ops(A)).toContainEqual(['select', 'id, author:users!author_id!inner(id)', { count: 'exact', head: true }])
        expect(sb.ops(A)).toContainEqual(['eq', 'author.username', 'alice'])
        expect(sb.ops(A)).toContainEqual(['match', LIVE])
        expect(sb.ops(A)).toContainEqual(['is', 'author.deleted_at', null])
    })
})

describe('getMyDrafts (IT-ARTQ-09/10)', () => {
    const draft = (plain: string, o: Record<string, unknown> = {}) => ({
        id: 'd1', title: 'T', excerpt: null, cover_path: null, word_count: 3, updated_at: 'u', plain_tail: plain,
        category: { slug: 'c' }, article_moods: [], clip: null, ...o,
    })
    const tail = async (plain: string) => { sb.reset(); sb.on(A, { data: [draft(plain)] }); return (await getMyDrafts())[0].tail }

    it('signed out -> [] without a query', async () => {
        h.uid.mockResolvedValue(null)
        expect(await getMyDrafts()).toEqual([]); expect(sb.allOps(A)).toHaveLength(0)
    })
    it('own, draft, not deleted, newest edit first, limit 60', async () => {
        sb.on(A, { data: [] })
        await getMyDrafts()
        for (const o of [['eq', 'author_id', 'u1'], ['eq', 'status', 'draft'], ['is', 'deleted_at', null],
        ['order', 'updated_at', { ascending: false }], ['limit', 60]]) expect(sb.ops(A)).toContainEqual(o)
    })
    it('maps moods (primary first, unique), clip and category', async () => {
        sb.on(A, {
            data: [draft('x', {
                article_moods: [{ role: 'secondary', mood: { slug: 'b' } }, { role: 'primary', mood: { slug: 'a' } }, { role: 'secondary', mood: { slug: 'b' } }],
                clip: { track: { title: 'S', artist: 'A' } },
            })],
        })
        const [d] = await getMyDrafts()
        expect(d.moods).toEqual(['a', 'b']); expect(d.clip).toEqual({ title: 'S', artist: 'A' }); expect(d.category).toBe('c')
    })
    // F-NEW-30
    it('does not fetch the full plain_text of 60 drafts just to show a 160-char tail', async () => {
        sb.on(A, { data: [] })
        await getMyDrafts()
        expect(topLevelCols(select(A))).not.toContain('plain_text')
    })

    describe('tail (tailOf, tested through the returned `tail`)', () => {
        it('empty / blank-only text -> empty string', async () => {
            expect(await tail('')).toBe(''); expect(await tail('  \n\t \n')).toBe('')
        })
        it('keeps the last 4 non-blank lines and collapses spaces/tabs', async () => {
            expect(await tail('l1\nl2\n\nl3\nl4\nl5\nl6')).toBe('l3\nl4\nl5\nl6')
            expect(await tail('a   b\t c')).toBe('a b c')
        })
        it('stops adding lines once the 160-char budget would be exceeded', async () => {
            const l = 'x'.repeat(100)
            expect(await tail(`${l}\n${l}\n${l}`)).toBe(l)
        })
        it('a last line longer than 160 is cut to its final 160 characters', async () => {
            expect(await tail('y'.repeat(300))).toBe('y'.repeat(160))
        })
        // F-NEW-31
        it('the cut never starts in the middle of a surrogate pair', async () => {
            expect(loneSurrogate(await tail(`${'😀'.repeat(100)}a`))).toBe(false)
        })
    })
})

describe('getMyDraft / getMyArticle (IT-ARTQ-11)', () => {
    const own = (o: Record<string, unknown> = {}) => ({
        id: 'd1', slug: 's', status: 'draft', title: 'T', content: { type: 'doc' }, cover_path: null, lang: 'th', lang_source: 'auto',
        music_clip_id: null, hook_start_ms: null, hook_end_ms: null, ownership_confirmed_at: null,
        category: { slug: 'c' }, article_moods: [], article_books: [], ...o,
    })
    it('signed out -> null; someone else\'s / missing -> null', async () => {
        h.uid.mockResolvedValue(null)
        expect(await getMyDraft(DID)).toBeNull(); expect(sb.allOps(A)).toHaveLength(0)
        h.uid.mockResolvedValue('u1')
        expect(await getMyDraft(DID)).toBeNull()
        expect(sb.ops(A)).toContainEqual(['eq', 'author_id', 'u1'])
    })
    it('getMyDraft = draft only; getMyArticle = draft or published; both exclude deleted', async () => {
        await getMyDraft(DID); expect(sb.ops(A)).toContainEqual(['in', 'status', ['draft']])
        await getMyArticle(DID); expect(sb.ops(A)).toContainEqual(['in', 'status', ['draft', 'published']])
        expect(sb.ops(A)).toContainEqual(['is', 'deleted_at', null])
    })
    it('maps fields: owned flag, hook range needs both bounds (0 is valid), books ordered, clip id', async () => {
        sb.on(A, {
            data: own({
                ownership_confirmed_at: '2026-11-01', hook_start_ms: 0, hook_end_ms: 9000, music_clip_id: 'c1',
                article_books: [{ position: 1, book_id: 'b1' }, { position: 0, book_id: 'b0' }],
            }),
        })
        const d = await getMyDraft(DID)
        expect(d).toMatchObject({ owned: true, hookRange: { start: 0, end: 9000 }, bookIds: ['b0', 'b1'], clipId: 'c1', categorySlug: 'c', lang: { lang: 'th', source: 'auto' } })
        sb.reset(); sb.on(A, { data: own({ hook_start_ms: 1000, hook_end_ms: null }) })
        expect((await getMyDraft(DID))!.hookRange).toBeNull()
    })
    it('only the author\'s own moods (source=owner) are returned, primary first', async () => {
        sb.on(A, {
            data: own({
                article_moods: [
                    { role: 'secondary', source: 'owner', mood: { slug: 'b' } }, { role: 'primary', source: 'owner', mood: { slug: 'a' } },
                    { role: 'primary', source: 'ai', mood: { slug: 'x' } },
                ],
            }),
        })
        expect((await getMyDraft(DID))!.moods).toEqual(['a', 'b'])
    })
    it('moods saved before `source` existed (source null) are not silently dropped', async () => {
        sb.on(A, { data: own({ article_moods: [{ role: 'primary', source: null, mood: { slug: 'old' } }] }) })
        expect((await getMyDraft(DID))!.moods).toEqual(['old'])
    })
    // F-NEW-29
    it('a non-UUID id (/th/drafts/xyz) is "not found", not a 500', async () => {
        sb.on(A, { error: { message: 'invalid input syntax for type uuid: "xyz"', code: '22P02' } })
        await expect(getMyDraft('xyz')).resolves.toBeNull()
    })
})

describe('getReportTopics (IT-ARTQ-12)', () => {
    const topics = [{ id: 1, name_th: 'สแปม', name_en: 'Spam', description_th: 'ก', description_en: null }]
    it('picks the language; filters active topics that apply to articles; sorted', async () => {
        sb.on('from:report_topics', { data: topics })
        expect(await getReportTopics('th')).toEqual([{ id: 1, label: 'สแปม', description: 'ก' }])
        expect(await getReportTopics('en')).toEqual([{ id: 1, label: 'Spam', description: null }])
        const ops = sb.ops('from:report_topics')
        expect(ops).toContainEqual(['eq', 'is_active', true]); expect(ops).toContainEqual(['contains', 'applies_to', ['article']])
        expect(ops).toContainEqual(['order', 'sort_order'])
    })
})

describe('library (IT-ARTQ-13)', () => {
    it('signed out -> [] and {0,0} without queries', async () => {
        h.uid.mockResolvedValue(null)
        expect(await getLibrary('saved')).toEqual([]); expect(await getLibraryCounts()).toEqual({ saved: 0, liked: 0 })
        expect(sb.client.from).not.toHaveBeenCalled()
    })
    it.each([['saved', 'saves'], ['liked', 'likes']] as const)('%s reads %s: own rows, live articles only, most recently clicked first, limit clamp', async (kind, table) => {
        sb.on(`from:${table}`, { data: [{ created_at: 'c', article: row({ id: 'k1' }) }, { created_at: 'c', article: null }] })
        const r = await getLibrary(kind, 999)
        expect(r.map((x) => x.id)).toEqual(['k1'])
        const ops = sb.ops(`from:${table}`)
        expect(ops).toContainEqual(['eq', 'user_id', 'u1'])
        expect(ops).toContainEqual(['match', { 'article.status': 'published', 'article.visibility': 'public' }])
        expect(ops).toContainEqual(['is', 'article.deleted_at', null])
        expect(ops).toContainEqual(['order', 'created_at', { ascending: false }])
        expect(ops).toContainEqual(['limit', 200])
        expect(select(`from:${table}`)).toContain('article:articles!inner(')
    })
    it('counts use the same live filter and come back per kind', async () => {
        sb.on('from:saves', { count: 3 }); sb.on('from:likes', { count: 5 })
        expect(await getLibraryCounts()).toEqual({ saved: 3, liked: 5 })
        expect(sb.ops('from:saves')).toContainEqual(['is', 'article.deleted_at', null])
        expect(sb.ops('from:saves')).toContainEqual(['select', 'article:articles!inner(id)', { count: 'exact', head: true }])
    })
    it('an unknown kind never queries a table named "undefined"', async () => {
        await getLibrary('bogus' as never).catch(() => { })
        expect(sb.client.from).not.toHaveBeenCalledWith(undefined)
    })
})

describe('getArticlesByBook (IT-ARTQ-14)', () => {
    it('inner join on the book, live rows, limit capped at 200', async () => {
        sb.on(A, { data: [] })
        await getArticlesByBook(BKID, 999)
        expect(select(A)).toContain('book_filter:article_books!inner(book_id)')
        expect(sb.ops(A)).toContainEqual(['eq', 'book_filter.book_id', BKID])
        expect(sb.ops(A)).toContainEqual(['limit', 200])
        expect(sb.ops(A)).toContainEqual(['match', LIVE])
    })
    // F-NEW-29
    it('a non-UUID book id (/th/b/xyz) is "no articles", not a 500', async () => {
        sb.on(A, { error: { message: 'invalid input syntax for type uuid', code: '22P02' } })
        await expect(getArticlesByBook('xyz')).resolves.toEqual([])
    })
})
