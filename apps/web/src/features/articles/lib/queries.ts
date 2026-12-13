import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { LangMix } from './detect-lang'
import { getCurrentUserId } from '@/lib/auth/session'
import { Locale } from '@/lib/i18n'
import { Article, TipTapNode } from '../types'
import type { User } from '@/features/profile/types'
import { safeTail } from '@/lib/safe-cut'

export type FeedTab = 'foryou' | 'trending' | 'latest' | 'following'
/** limit: จำนวนสูงสุดที่ต้องการ (ไม่ใส่ = FEED_LIMIT) */
export type FeedFilter = { tab: FeedTab; category?: string; mood?: string; lang?: string; limit?: number }

// ---------- Supabase mapping (อิงตาม init_schema.sql) ----------
const FEED_LIMIT = 200
const USER_LIMIT = 200 // หน้า profile: เพดานจำนวนเรื่องที่โหลด (ถ้าจะเกินให้ทำ pagination)
const AUTHOR_COLS = 'id, username, pen_name, tagline, bio, avatar_path, follower_count'

// คอลัมน์สำหรับ "การ์ด/ลิสต์": ไม่มี content (เนื้อเรื่องเต็ม) เพราะหนักมากและลิสต์ไม่ได้ใช้
const CARD_COLS = [
    'id', 'slug', 'title', 'lang', 'lang_mix', 'excerpt', 'reading_minutes', 'cover_path', 'published_at',
    'like_count', 'save_count', 'share_count', 'view_count', 'music_clip_id', 'hook_start_ms', 'hook_end_ms',
    'category:categories(slug)',
    'article_moods(role, mood:moods(slug))',
    'article_books(position, book_id)',
    'article_trend(score)',
    // เพลงของบทความ (ใช้ค้นหาด้วยชื่อเพลง/ศิลปิน): clip → track
    'music_clip:music_clips(track:music_tracks(title, artist))',
]
// คอลัมน์สำหรับ "หน้าอ่าน": เอา content เต็มมาด้วย
const FULL_COLS = [...CARD_COLS, 'content']

const CARD_SELECT = [...CARD_COLS, `author:users!author_id(${AUTHOR_COLS})`].join(',')
const ARTICLE_SELECT = [...FULL_COLS, `author:users!author_id(${AUTHOR_COLS})`].join(',')

type Sb = Awaited<ReturnType<typeof createClient>>
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

const LIVE = { status: 'published', visibility: 'public' } as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_IN_IDS = 100 // .in() ยาวเกินทำ URL ยาวเกิน (เหมือน FOR_YOU_POOL)

// ลิสต์ไม่ดึง content: ใส่เอกสารว่างไว้กันโค้ดที่อ่าน a.content แล้วพัง
const EMPTY_DOC = { type: 'doc', content: [] }

const toArticle = (r: Row): Article => {
    const moodRows = [...(r.article_moods ?? [])].sort(
        (a: Row, b: Row) => Number(b.role === 'primary') - Number(a.role === 'primary'),
    )
    const moods = [...new Set<string>(moodRows.map((m: Row) => m.mood?.slug).filter(Boolean))]
    const book = [...(r.article_books ?? [])].sort((a: Row, b: Row) => a.position - b.position)[0]
    return {
        id: r.id,
        slug: r.slug,
        title: r.title,
        lang: r.lang,
        lang_mix: (r.lang_mix ?? {}) as LangMix,
        author: r.author as User,
        category: r.category?.slug ?? '',
        moods,
        excerpt: r.excerpt ?? '',
        content: (r.content ?? EMPTY_DOC) as TipTapNode,
        reading_minutes: r.reading_minutes,
        clip_id: r.music_clip_id ?? null,
        music: r.music_clip?.track
            ? { title: r.music_clip.track.title as string, artist: (r.music_clip.track.artist ?? null) as string | null }
            : null,
        hook_start_ms: r.hook_start_ms ?? null,
        hook_end_ms: r.hook_end_ms ?? null,
        book_id: book?.book_id ?? null,
        editors_pick: false,
        like_count: r.like_count ?? 0,
        save_count: r.save_count ?? 0,
        share_count: r.share_count ?? 0,
        view_count: r.view_count ?? 0,
        reads_completed: 0,
        published_at: r.published_at,
        cover_path: r.cover_path ?? null,
    }
}

const idBySlug = async (sb: Sb, table: 'categories' | 'moods', slug: string) => {
    const { data, error } = await sb.from(table).select('id').eq('slug', slug).maybeSingle<{ id: number }>()
    if (error) throw error
    return data?.id ?? null
}

// ใช้ getCurrentUserId (ควรห่อ cache() ใน lib/auth/session.ts) แทนการเรียก sb.auth.getUser() เอง
// จะได้ไม่ยิง Supabase Auth ซ้ำใน request เดียวกัน
const followingIds = async (sb: Sb): Promise<string[]> => {
    const uid = await getCurrentUserId()
    if (!uid) return []
    const { data, error } = await sb.from('follows').select('following_id').eq('follower_id', uid).limit(MAX_IN_IDS)
    if (error) throw error
    // เพดาน 100 กัน URL ยาว (ผู้ใช้ที่ follow เกิน 100 ต้องทำ RPC ฝั่ง DB ภายหลัง)
    return (data ?? []).map((r) => r.following_id as string).slice(0, MAX_IN_IDS)
}

// ---------- For you ----------
// ถ้าไม่มีโปรไฟล์/ปิดปรับแต่ง/RPC พลาด คืน null → getFeed ถอยไป trending
// (.in('id', ids) จำกัดที่ 100 ตัวกัน URL ยาวเกิน จึงมีฟีดสำหรับคุณสูงสุด 100 เรื่อง)
const FOR_YOU_POOL = 100
async function getForYou(sb: Sb, f: FeedFilter, limit: number): Promise<Article[] | null> {
    const uid = await getCurrentUserId()
    if (!uid) return null

    const { data: ranked, error } = await sb.rpc('feed_for_you', {
        p_limit: FOR_YOU_POOL, p_offset: 0, p_lang: f.lang ?? null,
    })
    if (error) { console.error('[getFeed] feed_for_you failed', error.message); return null }
    const ids = ((ranked ?? []) as { article_id: string }[]).map((r) => r.article_id)
    if (!ids.length) return null

    const moodId = f.mood ? await idBySlug(sb, 'moods', f.mood) : null
    if (f.mood && moodId == null) return []

    let select = CARD_SELECT
    if (f.category) select += ',cat_filter:categories!inner(slug)'
    if (moodId != null) select += ',mood_filter:article_moods!inner(mood_id)'
    let q = sb.from('articles').select(select).in('id', ids).match(LIVE).is('deleted_at', null)
    if (f.category) q = q.eq('cat_filter.slug', f.category)
    if (moodId != null) q = q.eq('mood_filter.mood_id', moodId)
    const { data, error: e2 } = await q.returns<Row[]>()
    if (e2) throw e2

    const order = new Map(ids.map((id, i) => [id, i]))
    return (data ?? [])
        .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
        .slice(0, limit)
        .map(toArticle)
}

// ---------- Feed ----------
export async function getFeed(f: FeedFilter): Promise<Article[]> {
    const sb = await createClient()
    const n = Number(f.limit ?? FEED_LIMIT)
    const limit = Number.isFinite(n) ? Math.min(Math.max(1, n), FEED_LIMIT) : FEED_LIMIT

    if (f.tab === 'foryou') {
        const picked = await getForYou(sb, f, limit)
        if (picked) return picked
        return getFeed({ ...f, tab: 'trending' })
    }

    // รอบเดียวพร้อมกัน: รายชื่อคนที่ติดตาม (เฉพาะแท็บ following) + id ของ mood
    const [authorIds, moodId] = await Promise.all([
        f.tab === 'following' ? followingIds(sb) : null,
        f.mood ? idBySlug(sb, 'moods', f.mood) : null,
    ])
    if (authorIds && !authorIds.length) return []
    if (f.mood && moodId == null) return []

    const run = (byTrend: boolean, lim: number) => {
        let select = CARD_SELECT
        // หมวด: inner join ในคิวรีหลักเลย (เดิมต้องยิงหา category_id ก่อนอีกรอบ)
        if (f.category) select += ',cat_filter:categories!inner(slug)'
        if (moodId != null) select += ',mood_filter:article_moods!inner(mood_id)'

        let q = sb.from('articles').select(select).match(LIVE).is('deleted_at', null)
        if (f.category) q = q.eq('cat_filter.slug', f.category)
        if (moodId != null) q = q.eq('mood_filter.mood_id', moodId)
        if (f.lang) q = q.eq('lang', f.lang)
        if (authorIds) q = q.in('author_id', authorIds)
        // trending: ให้ DB เรียงตามคะแนนเลย (เดิมดึง 200 เรื่องล่าสุดมาเรียงใน JS ทำให้เรื่องที่ hot แต่เก่าไม่เคยขึ้น)
        if (byTrend) q = q.order('article_trend(score)', { ascending: false, nullsFirst: false })
        return q.order('published_at', { ascending: false }).limit(lim).returns<Row[]>()
    }

    let data: Row[]
    if (f.tab === 'trending') {
        const r = await run(true, limit)
        if (r.error) {
            // กันพลาด: ถ้า PostgREST ไม่รับการเรียงตาม relation ให้ถอยกลับไปวิธีเดิม
            console.error('[getFeed] order by trend failed, falling back', r.error)
            const r2 = await run(false, FEED_LIMIT)
            if (r2.error) throw r2.error
            data = r2.data ?? []
        } else {
            data = r.data ?? []
        }
    } else {
        const r = await run(false, limit)
        if (r.error) throw r.error
        data = r.data ?? []
    }

    if (f.tab !== 'trending') return data.map(toArticle)

    return data
        .map((r) => ({ a: toArticle(r), score: (r.article_trend?.score as number | undefined) ?? 0 }))
        .sort((x, y) => y.score - x.score || +new Date(y.a.published_at) - +new Date(x.a.published_at))
        .slice(0, limit)
        .map((x) => x.a)
}

// ---------- Article ----------
// หน้าอ่านเท่านั้นที่ต้องการ content เต็ม
export const getArticle = cache(async (raw: string): Promise<Article | null> => {
    let slug = raw
    try { slug = decodeURIComponent(raw) } catch { }
    slug = slug.normalize('NFC')
    const sb = await createClient()
    const { data, error } = await sb.from('articles').select(ARTICLE_SELECT).match(LIVE).is('deleted_at', null).eq('slug', slug).maybeSingle<Row>()
    if (error) throw error
    return data ? toArticle(data) : null
})

export async function getArticlesByUser(username: string, limit: number = USER_LIMIT): Promise<Article[]> {
    const sb = await createClient()
    const select = [...CARD_COLS, `author:users!author_id!inner(${AUTHOR_COLS})`].join(',')
    const { data, error } = await sb
        .from('articles')
        .select(select)
        .match(LIVE)
        .is('deleted_at', null)
        .eq('author.username', username)
        .is('author.deleted_at', null)
        .order('published_at', { ascending: false })
        .limit(Math.min(limit, USER_LIMIT))
        .returns<Row[]>()
    if (error) throw error
    return (data ?? []).map(toArticle)
}

/** จำนวนเรื่องจริงของผู้เขียน (รายการด้านบนโหลดสูงสุด USER_LIMIT) */
export async function countArticlesByUser(username: string): Promise<number> {
    const sb = await createClient()
    const { count, error } = await sb
        .from('articles')
        .select('id, author:users!author_id!inner(id)', { count: 'exact', head: true })
        .match(LIVE)
        .is('deleted_at', null)
        .eq('author.username', username)
        .is('author.deleted_at', null)
    if (error) throw error
    return count ?? 0
}

// ---------- Drafts / แก้ไขบทความของตัวเอง ----------
export type DraftItem = {
    id: string; title: string; excerpt: string | null
    cover_path: string | null; word_count: number; updated_at: string
    category: string
    moods: string[]                                  // ตัวแรก = primary
    clip: { title: string; artist: string } | null
    tail: string                                     // ท้ายเรื่องที่เขียนค้างไว้
}

const TAIL_CHARS = 160
const TAIL_LINES = 4

const tailOf = (plain: string) => {
    const lines = plain.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean)
    const out: string[] = []
    let len = 0
    for (let i = lines.length - 1; i >= 0 && out.length < TAIL_LINES; i--) {
        if (out.length && len + lines[i].length > TAIL_CHARS) break
        out.unshift(lines[i])
        len += lines[i].length
    }
    const t = out.join('\n')
    return t.length > TAIL_CHARS ? safeTail(t, TAIL_CHARS) : t
}

export async function getMyDrafts(): Promise<DraftItem[]> {
    const uid = await getCurrentUserId()
    if (!uid) return []
    const sb = await createClient()
    const { data, error } = await sb
        .from('articles')
        .select(
            'id, title, excerpt, cover_path, word_count, updated_at, plain_tail, ' +
            'category:categories(slug), article_moods(role, mood:moods(slug)), ' +
            'clip:music_clips(track:music_tracks(title, artist))',
        )
        .eq('author_id', uid)
        .eq('status', 'draft')
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(60)
        .returns<Row[]>()
    if (error) throw error
    return (data ?? []).map((r) => {
        const moods = [...(r.article_moods ?? [])]
            .sort((a: Row, b: Row) => Number(b.role === 'primary') - Number(a.role === 'primary'))
            .map((m: Row) => m.mood?.slug).filter(Boolean) as string[]
        const plain = String(r.plain_tail ?? '')
        const track = r.clip?.track
        return {
            id: r.id, title: r.title, excerpt: r.excerpt, cover_path: r.cover_path ?? null,
            word_count: r.word_count, updated_at: r.updated_at,
            category: r.category?.slug ?? '',
            moods: [...new Set(moods)],
            clip: track ? { title: track.title, artist: track.artist } : null,
            tail: tailOf(plain),
        }
    })
}

export type DraftFull = {
    id: string; slug: string; status: 'draft' | 'published'
    title: string; content: unknown; coverUrl: string
    categorySlug: string; bookIds: string[]; clipId: string
    hookRange: { start: number; end: number } | null
    moods: string[]; lang: { lang: string; source: 'auto' | 'author' }; owned: boolean
}

const OWN_SELECT =
    'id,slug,status,title,content,cover_path,lang,lang_source,music_clip_id,hook_start_ms,hook_end_ms,ownership_confirmed_at,' +
    'category:categories(slug),article_moods(role,source,mood:moods(slug)),article_books(position,book_id)'

async function fetchOwn(id: string, statuses: ('draft' | 'published')[]): Promise<DraftFull | null> {
    if (!UUID.test(id)) return null // /drafts/xyz = ไม่พบ ไม่ใช่ 500
    const uid = await getCurrentUserId()
    if (!uid) return null
    const sb = await createClient()
    const { data, error } = await sb
        .from('articles')
        .select(OWN_SELECT)
        .eq('id', id)
        .eq('author_id', uid)
        .in('status', statuses)
        .is('deleted_at', null)
        .maybeSingle<Row>()
    if (error) throw error
    if (!data) return null

    const moods = [...new Set<string>(
        [...(data.article_moods ?? [])]
            .filter((m: Row) => m.source === 'owner' || m.source == null) // mood จาก AI/แอดมินไม่ใช่ตัวเลือกของผู้เขียน (แถวเก่าที่ยังไม่มี source นับเป็นของผู้เขียน)
            .sort((a: Row, b: Row) => Number(b.role === 'primary') - Number(a.role === 'primary'))
            .map((m: Row) => m.mood?.slug)
            .filter(Boolean),
    )]
    const bookIds = [...(data.article_books ?? [])]
        .sort((a: Row, b: Row) => a.position - b.position)
        .map((b: Row) => b.book_id as string)

    return {
        id: data.id,
        slug: data.slug,
        status: data.status,
        title: data.title,
        content: data.content,
        coverUrl: data.cover_path ?? '',
        categorySlug: data.category?.slug ?? '',
        bookIds,
        clipId: data.music_clip_id ?? '',
        hookRange: data.hook_start_ms != null && data.hook_end_ms != null
            ? { start: data.hook_start_ms, end: data.hook_end_ms } : null,
        moods,
        lang: { lang: data.lang, source: data.lang_source },
        owned: !!data.ownership_confirmed_at,
    }
}

/** เฉพาะฉบับร่าง (หน้า /drafts/[id]) */
export const getMyDraft = (id: string) => fetchOwn(id, ['draft'])
/** ฉบับร่างหรือที่เผยแพร่แล้ว (หน้า /articles/[id])/edit */
export const getMyArticle = (id: string) => fetchOwn(id, ['draft', 'published'])

type TopicRow = {
    id: number; name_th: string; name_en: string
    description_th: string | null; description_en: string | null
}

export async function getReportTopics(locale: Locale) {
    const sb = await createClient()
    const { data, error } = await sb
        .from('report_topics')
        .select('id,name_th,name_en,description_th,description_en')
        .eq('is_active', true)
        .contains('applies_to', ['article'])
        .order('sort_order')
        .returns<TopicRow[]>()
    if (error) throw error

    const th = locale === 'th'
    return (data ?? []).map((r) => ({
        id: r.id,
        label: th ? r.name_th : r.name_en,
        description: th ? r.description_th : r.description_en,
    }))
}

// ---------- Library: เรื่องที่ผู้ใช้บันทึก / ถูกใจไว้ ----------
export type LibraryKind = 'saved' | 'liked'
const LIBRARY_LIMIT = 200 // ถ้าจะเกินให้ทำ pagination

const LIBRARY_TABLE = { saved: 'saves', liked: 'likes' } as const
const validKind = (k: unknown) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(LIBRARY_TABLE, k)

/**
 * เรียงตามเวลาที่กดล่าสุดก่อน (ไม่ใช่วันที่เผยแพร่)
 * RLS ของ saves/likes ให้เห็นเฉพาะแถวของตัวเอง; เรื่องที่ถูกลบ/ซ่อน/ไม่สาธารณะถูกกรองออกด้วย inner join
 */
export async function getLibrary(kind: LibraryKind, limit: number = LIBRARY_LIMIT): Promise<Article[]> {
    if (!validKind(kind)) return []
    const uid = await getCurrentUserId()
    if (!uid) return []
    const sb = await createClient()
    const { data, error } = await sb
        .from(LIBRARY_TABLE[kind])
        .select(`created_at, article:articles!inner(${CARD_SELECT})`)
        .eq('user_id', uid)
        .match({ 'article.status': 'published', 'article.visibility': 'public' })
        .is('article.deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(Math.min(Math.max(1, limit), LIBRARY_LIMIT))
        .returns<Row[]>()
    if (error) throw error
    return (data ?? []).filter((r) => r.article).map((r) => toArticle(r.article))
}

const libraryCount = async (sb: Sb, kind: LibraryKind, uid: string): Promise<number> => {
    if (!validKind(kind)) return 0
    const { count, error } = await sb
        .from(LIBRARY_TABLE[kind])
        .select('article:articles!inner(id)', { count: 'exact', head: true })
        .eq('user_id', uid)
        .match({ 'article.status': 'published', 'article.visibility': 'public' })
        .is('article.deleted_at', null)
    if (error) throw error
    return count ?? 0
}

/** จำนวนบนแท็บ: นับเฉพาะเรื่องที่ยังเปิดอ่านได้ (ตรงกับรายการที่เห็นจริง) */
export async function getLibraryCounts(): Promise<Record<LibraryKind, number>> {
    const uid = await getCurrentUserId()
    if (!uid) return { saved: 0, liked: 0 }
    const sb = await createClient()
    const [saved, liked] = await Promise.all([libraryCount(sb, 'saved', uid), libraryCount(sb, 'liked', uid)])
    return { saved, liked }
}

/** บทความที่อ้างอิงหนังสือเล่มนี้ (หน้า /b/[id]) */
export async function getArticlesByBook(bookId: string, limit = 60): Promise<Article[]> {
    if (!UUID.test(bookId)) return []
    const sb = await createClient()
    const select = [...CARD_COLS, "author:users!author_id(" + AUTHOR_COLS + ")", 'book_filter:article_books!inner(book_id)'].join(',')
    const { data, error } = await sb
        .from('articles')
        .select(select)
        .match(LIVE)
        .is('deleted_at', null)
        .eq('book_filter.book_id', bookId)
        .order('published_at', { ascending: false })
        .limit(Math.min(limit, USER_LIMIT))
        .returns<Row[]>()
    if (error) throw error
    return (data ?? []).map(toArticle)
}