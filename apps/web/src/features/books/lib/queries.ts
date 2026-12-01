import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserId } from '@/lib/auth/session'
import type { Row } from '@/lib/supabase/helpers'
import type { Book, BookOption, BuyLink, MyBookRow } from '../types'
import type { Shop } from './shops'

export type { BookOption, MyBookRow } from '../types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OWNER = 'owner:users!owner_id(username, pen_name, avatar_path)'
const BOOK_COLS = `id, owner_id, title, cover_path, blurb, price_thb, buy_links, ${OWNER}`

const toLinks = (raw: unknown): BuyLink[] =>
    (Array.isArray(raw) ? raw : []).flatMap((l: Row) =>
        typeof l?.url === 'string' && typeof l?.label === 'string'
            ? [{ label: l.label, url: l.url, price: typeof l.price === 'number' ? l.price : null }]
            : [],
    )

const toBook = (r: Row): Book => ({
    id: r.id,
    owner_id: r.owner_id,
    title: r.title,
    author_username: r.owner?.username ?? '',
    author_name: r.owner?.pen_name ?? r.owner?.username ?? '',
    author_avatar: r.owner?.avatar_path ?? null,
    cover_path: r.cover_path ?? null,
    blurb: r.blurb ?? null,
    price_thb: r.price_thb == null ? null : Number(r.price_thb),
    buy_links: toLinks(r.buy_links),
})

/** หน้าหนังสือ: page กับ generateMetadata ใช้ร่วมกัน (ยิง DB ครั้งเดียวต่อ request) */
export const getBook = cache(async (id: string | null): Promise<Book | null> => {
    if (!id || !UUID.test(id)) return null
    const sb = await createClient()
    const { data, error } = await sb.from('books').select(BOOK_COLS).eq('id', id).maybeSingle<Row>()
    if (error) throw error
    return data ? toBook(data) : null
})

/** ร้านที่รองรับ (ใช้เติมชื่อร้านและตรวจลิงก์ในฟอร์ม) */
export const getBookShops = cache(async (): Promise<Shop[]> => {
    const sb = await createClient()
    const { data, error } = await sb
        .from('book_link_domains')
        .select('domain, label')
        .eq('is_active', true)
        .order('sort_order')
        .returns<Shop[]>()
    if (error) throw error
    return data ?? []
})

/** ตัวเลือกในฟอร์มเขียนบทความ */
export async function getMyBooks(): Promise<BookOption[]> {
    const uid = await getCurrentUserId()
    if (!uid) return []
    const sb = await createClient()
    const { data, error } = await sb
        .from('books')
        .select('id, title, cover_path')
        .eq('owner_id', uid)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .returns<BookOption[]>()
    if (error) throw error
    return data ?? []
}

/** หน้า "หนังสือของฉัน" (รวมเล่มที่ถูกซ่อน) */
export async function getMyBookRows(): Promise<MyBookRow[]> {
    const uid = await getCurrentUserId()
    if (!uid) return []
    const sb = await createClient()
    const { data, error } = await sb
        .from('books')
        .select('id, title, cover_path, status, price_thb, buy_links')
        .eq('owner_id', uid)
        .order('created_at', { ascending: false })
        .returns<Row[]>()
    if (error) throw error
    return (data ?? []).map((r) => ({
        id: r.id,
        title: r.title,
        cover_path: r.cover_path ?? null,
        status: r.status,
        price_thb: r.price_thb == null ? null : Number(r.price_thb),
        link_count: toLinks(r.buy_links).length,
    }))
}

/** ชั้นหนังสือบนโปรไฟล์ */
export async function getBooksByUser(username: string): Promise<Book[]> {
    const sb = await createClient()
    const { data, error } = await sb
        .from('books')
        .select(`id, owner_id, title, cover_path, blurb, price_thb, buy_links, owner:users!owner_id!inner(username, pen_name, avatar_path)`)
        .eq('owner.username', username)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .returns<Row[]>()
    if (error) throw error
    return (data ?? []).map(toBook)
}

/** หนังสือที่แนบกับบทความ เรียงตาม position */
export async function getBooksOfArticle(articleId: string): Promise<Book[]> {
    const sb = await createClient()
    const { data, error } = await sb
        .from('article_books')
        .select(`position, book:books!inner(${BOOK_COLS})`)
        .eq('article_id', articleId)
        .eq('book.status', 'active')
        .order('position')
        .returns<Row[]>()
    if (error) throw error
    return (data ?? []).filter((r) => r.book).map((r) => toBook(r.book))
}
