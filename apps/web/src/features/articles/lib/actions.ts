'use server'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserId } from '@/lib/auth/session'
import { docToPlainText } from '@/lib/plain-text'
import { makeSlug } from '@/lib/slug'
import { getT, type Locale } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'
import { MAX_BOOKS_PER_ARTICLE } from '@/features/books/lib/shops'

export type SaveInput = {
    id?: string            // มี = แก้ draft เดิม
    mode: 'draft' | 'publish' | 'update'
    locale: Locale
    title: string
    doc: string            // JSON string ของเอกสาร TipTap (ส่งเป็น string เพื่อกัน Server Action serialization ตัด attrs)
    categorySlug: string
    bookIds: string[]
    clipId: string
    coverUrl?: string
    hookStartMs?: number | null // ช่วง hook ที่ผู้เขียนเลือกเอง (เฉพาะบทความนี้ ไม่บันทึกเป็นฮุคของเพลง)
    hookEndMs?: number | null
    moods: string[] // ตัวแรก = primary
    lang: { lang: string; source: 'auto' | 'author' }
    owned: boolean
}

export type SaveResult = { ok: false; error: string } | { ok: true; slug: string; id: string }

const MAX_TITLE = 150
const MAX_MOODS = 3
const SLUG_RETRIES = 3
const MIN_HOOK_MS = 3000
const MAX_HOOK_MS = 120000
const MAX_DOC_BYTES = 450_000 // constraint articles_content_shape ใน DB = 500,000 (pg_column_size) จึงเผื่อไว้

const segmenter = new Intl.Segmenter(['th', 'en'], { granularity: 'word' })
const countWords = (s: string) => {
    let n = 0
    for (const x of segmenter.segment(s)) if (x.isWordLike) n++
    return n
}

type PMNode = { type?: string; attrs?: { src?: unknown }; content?: PMNode[] }

/** รูปในบทความต้องมาจากโฟลเดอร์ inline ของผู้ใช้คนนี้เท่านั้น (ห้าม data URL หรือ URL ภายนอก); src = null ผ่าน */
const hasForeignImage = (n: PMNode, prefix: string): boolean => {
    if (n.type === 'figure' && n.attrs?.src != null) {
        if (typeof n.attrs.src !== 'string' || !n.attrs.src.startsWith(prefix)) return true
    }
    return !!n.content?.some((c) => hasForeignImage(c, prefix))
}

export async function saveArticle(input: SaveInput): Promise<SaveResult> {
    const t = getT(input.locale)
    const fail = (error: string): SaveResult => ({ ok: false, error })

    const uid = await getCurrentUserId()
    if (!uid) return fail(t.articles.errLogin)

    // ---- เอกสาร: เช็กขนาดก่อน parse แล้วค่อยตรวจรูป ----
    if (typeof input.doc !== 'string' || Buffer.byteLength(input.doc, 'utf8') > MAX_DOC_BYTES) {
        return fail(t.articles.errTooLarge)
    }
    let docObj: unknown
    try { docObj = JSON.parse(input.doc) } catch { return fail(t.articles.errSave) }
    if (!docObj || typeof docObj !== 'object' || (docObj as PMNode).type !== 'doc') return fail(t.articles.errSave)

    const inlinePrefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/article-covers/${uid}/inline/`
    if (hasForeignImage(docObj as PMNode, inlinePrefix)) return fail(t.articles.errImage)

    const sb = await createClient()

    let live = false
    if (input.id) {
        const { data } = await sb
            .from('articles')
            .select('status')
            .eq('id', input.id)
            .eq('author_id', uid)
            .is('deleted_at', null)
            .maybeSingle<{ status: string }>()
        live = data?.status === 'published'
    }

    const publish = input.mode === 'publish' || live

    // ---- validate (ฝั่ง server ไม่เชื่อ client) ----
    const title = input.title.trim().slice(0, MAX_TITLE)
    const plain = docToPlainText(docObj).trim()
    if (!title) return fail(t.articles.errTitle)
    if (!input.categorySlug) return fail(t.articles.errCategory)
    if (publish && plain.length < 1) return fail(t.articles.errEmpty)
    if (publish && !input.owned) return fail(t.articles.errOwnership)
    if (publish && input.moods.length < 1) return fail(t.articles.errMood)

    // หนังสือที่แนบ: ไม่ซ้ำ, สูงสุด MAX_BOOKS_PER_ARTICLE (DB ตรวจเจ้าของ/สถานะซ้ำใน set_article_books)
    const bookIds = [...new Set((Array.isArray(input.bookIds) ? input.bookIds : []).filter((x): x is string => typeof x === 'string'))]
    if (bookIds.length > MAX_BOOKS_PER_ARTICLE) return fail(getBooksDict(input.locale).errArticleLimit(MAX_BOOKS_PER_ARTICLE))

    // ปกต้องอยู่ใน folder ของผู้ใช้คนนี้ใน bucket article-covers เท่านั้น
    const coverPrefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/article-covers/${uid}/`
    const coverUrl = typeof input.coverUrl === 'string' ? input.coverUrl : ''
    const rest = coverUrl.startsWith(coverPrefix) ? coverUrl.slice(coverPrefix.length) : ''
    const coverPath = /^[\w-]+\.(webp|jpe?g|png)$/i.test(rest) ? coverUrl : null

    // ช่วง hook เอง: ต้องมีเพลงเลือกอยู่, เป็นจำนวนเต็ม, ยาว 3–120 วินาที, ไม่เกินความยาวเพลง
    // ไม่ผ่านข้อใดก็ทิ้งเป็น null (ใช้ฮุคของแอดมินตามเดิม)
    let hookStart: number | null = null
    let hookEnd: number | null = null
    const hs = input.hookStartMs
    const he = input.hookEndMs
    if (
        input.clipId && typeof hs === 'number' && typeof he === 'number' &&
        Number.isInteger(hs) && Number.isInteger(he) && hs >= 0 &&
        he - hs >= MIN_HOOK_MS && he - hs <= MAX_HOOK_MS
    ) {
        const { data } = await sb
            .from('music_clips')
            .select('track:music_tracks(duration_sec)')
            .eq('id', input.clipId)
            .maybeSingle<{ track: { duration_sec: number } | null }>()
        const durMs = (data?.track?.duration_sec ?? 0) * 1000
        if (durMs > 0 && he <= durMs) { hookStart = hs; hookEnd = he }
    }

    const words = countWords(plain)
    const now = new Date().toISOString()
    const base = {
        title,
        lang: input.lang.lang,
        lang_source: input.lang.source,
        content: docObj,
        plain_text: plain,
        excerpt: (plain.split('\n').find((l) => l.trim()) ?? '').slice(0, 160),
        word_count: Math.max(1, words),
        reading_minutes: Math.max(1, Math.ceil(words / 200)),
        music_clip_id: input.clipId || null,
        hook_start_ms: hookStart,
        hook_end_ms: hookEnd,
        visibility: 'public',
        status: publish ? 'published' : 'draft',
        ownership_confirmed_at: input.owned ? now : null,
        cover_path: coverPath,
    }
    const moods = [...new Set(input.moods)].slice(0, MAX_MOODS)

    // ---- บันทึกแบบ atomic ผ่าน RPC; slug ชน (23505) → สุ่มใหม่แล้วลองซ้ำ ----
    let slug = ''
    let id = input.id ?? ''
    let saved = false
    let lastErr: { code?: string; message: string } | null = null

    if (input.id) {
        const { data, error } = await sb.rpc('update_article', {
            p_id: input.id,
            p_article: base,
            p_category_slug: input.categorySlug,
            p_mood_slugs: moods,
            p_book_id: bookIds[0] ?? null,
        })
        if (error) lastErr = error
        else { saved = true; slug = data as string }
    } else {
        for (let i = 0; i < SLUG_RETRIES && !saved; i++) {
            const s = makeSlug(title)
            const { data, error } = await sb.rpc('create_article', {
                p_article: { ...base, slug: s },
                p_category_slug: input.categorySlug,
                p_mood_slugs: moods,
                p_book_id: bookIds[0] ?? null,
            })
            if (!error) { saved = true; slug = s; id = data as string; break }
            lastErr = error
            if (error.code !== '23505') break
        }
    }

    if (!saved) {
        console.error('[saveArticle]', lastErr)
        const msg = lastErr?.message ?? ''
        if (lastErr?.code === '42501') return fail(t.articles.errLogin)
        if (lastErr?.code === '23514') return fail(t.articles.errTooLarge)
        if (msg.includes('invalid_media')) return fail(t.articles.errImage)
        if (msg.includes('category_not_found')) return fail(t.articles.errCategory)
        if (msg.includes('book_not_found')) return fail(t.articles.errBook)
        if (msg.includes('ownership_required')) return fail(t.articles.errOwnership)
        if (msg.includes('empty_content')) return fail(t.articles.errEmpty)
        return fail(t.articles.errSave)
    }

    const { error: bookErr } = await sb.rpc('set_article_books', { p_article: id, p_book_ids: bookIds })
    if (bookErr) {
        console.error('[setArticleBooks]', bookErr)
        const bt = getBooksDict(input.locale)
        const m = bookErr.message ?? ''
        return fail(m.includes('book_not_found') ? bt.errBookMissing
            : m.includes('too_many_books') ? bt.errArticleLimit(MAX_BOOKS_PER_ARTICLE) : t.articles.errSave)
    }

    if (input.mode === 'publish' && !live) redirect(`/${input.locale}/a/${encodeURIComponent(slug)}`)
    return { ok: true, slug, id }
}

/** ลบ (soft delete) ผ่าน RPC delete_article — เช็กเจ้าของใน DB เอง; onlyDraft = true จำกัดเฉพาะฉบับร่าง */
async function softDelete(id: string, onlyDraft: boolean): Promise<{ ok: boolean }> {
    if (typeof id !== 'string' || !id) return { ok: false }
    const uid = await getCurrentUserId()
    if (!uid) return { ok: false }
    const sb = await createClient()
    const { data, error } = await sb.rpc('delete_article', { p_id: id, p_only_draft: onlyDraft })
    if (error) {
        console.error('[deleteArticle]', error)
        return { ok: false }
    }
    return { ok: data === true }
}

/** ลบฉบับร่าง (หน้า /drafts) */
export async function deleteDraft(id: string): Promise<{ ok: boolean }> {
    return softDelete(id, true)
}

/** ลบบทความ ไม่ว่าจะเป็นฉบับร่างหรือที่เผยแพร่แล้ว (ปุ่มในแถบหน้าอ่าน) */
export async function deleteArticle(id: string): Promise<{ ok: boolean }> {
    return softDelete(id, false)
}

export type ReportResult =
    | { ok: true }
    | { ok: false; code: 'login' | 'not_found' | 'own' | 'bad_topic' | 'rate_limited' | 'duplicate' | 'error' }

export async function reportArticle(articleId: string, topicId: number, reason?: string): Promise<ReportResult> {
    const supabase = await createClient() // ⚠️ ใช้ตัวเดียวกับ action อื่นในไฟล์
    const { data, error } = await supabase.rpc('report_article', {
        p_article_id: articleId, p_topic_id: topicId, p_reason: reason ?? null,
    })
    if (error) return { ok: false, code: 'error' }
    if (data === 'ok') return { ok: true }
    return { ok: false, code: data as Exclude<ReportResult, { ok: true }>['code'] }
}