'use server'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserId } from '@/lib/auth/session'
import { hostOf, MAX_BOOK_LINKS, MAX_BOOKS_PER_USER, normalizeUrl, parsePrice } from './shops'

export type BookInput = {
    title: string
    blurb: string
    price: string
    coverUrl: string
    links: { label: string; url: string; price: string }[]
}

export type BookErrorCode =
    | 'login' | 'title' | 'blurb' | 'price' | 'cover' | 'links' | 'link_url'
    | 'domain' | 'limit' | 'not_found' | 'save'
export type BookResult = { ok: true; id: string } | { ok: false; error: BookErrorCode; detail?: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail = (error: BookErrorCode, detail?: string): { ok: false; error: BookErrorCode; detail?: string } =>
    ({ ok: false, error, detail })

type Row = {
    title: string
    blurb: string | null
    price_thb: number | null
    cover_path: string | null
    buy_links: { label: string; url: string; price: number | null }[]
}

/** ไม่เชื่อค่าจาก client: ตรวจทุกช่อง แล้วค่อยส่งให้ DB (DB ตรวจโดเมนซ้ำอีกชั้น) */
function parse(input: BookInput, uid: string): { ok: true; row: Row } | ReturnType<typeof fail> {
    const title = String(input.title ?? '').trim()
    if (!title || title.length > 150) return fail('title')

    const blurb = String(input.blurb ?? '').trim()
    if (blurb.length > 1000) return fail('blurb')

    const price = parsePrice(String(input.price ?? ''))
    if (Number.isNaN(price)) return fail('price')

    // ปกต้องเป็นไฟล์ใน bucket book-covers ของผู้ใช้คนนี้เท่านั้น
    let cover: string | null = null
    const coverUrl = String(input.coverUrl ?? '')
    if (coverUrl) {
        const base = process.env.NEXT_PUBLIC_SUPABASE_URL
        if (!base) return fail('cover') // fail closed: ห้ามสร้าง prefix "undefined/..."
        const prefix = `${base}/storage/v1/object/public/book-covers/${uid}/`
        const rest = coverUrl.startsWith(prefix) ? coverUrl.slice(prefix.length) : ''
        if (!/^[\w-]+\.(webp|jpe?g|png)$/i.test(rest)) return fail('cover')
        cover = coverUrl
    }

    // แถวว่างทั้งแถวข้ามไป
    const rows = (Array.isArray(input.links) ? input.links : []).filter(
        (l) => l && (String(l.url ?? '').trim() || String(l.label ?? '').trim() || String(l.price ?? '').trim()),
    )
    if (rows.length > MAX_BOOK_LINKS) return fail('links')

    const buy_links: Row['buy_links'] = []
    for (const [i, l] of rows.entries()) {
        const label = String(l.label ?? '').trim().slice(0, 30)
        const url = normalizeUrl(String(l.url ?? ''))
        if (!url) return fail('link_url', String(i + 1))
        if (!label) return fail('links', String(i + 1))
        const p = parsePrice(String(l.price ?? ''))
        if (Number.isNaN(p)) return fail('price', String(i + 1))
        buy_links.push({ label, url, price: p })
    }

    return { ok: true, row: { title, blurb: blurb || null, price_thb: price, cover_path: cover, buy_links } }
}

const fromDb = (e: { code?: string; message?: string; details?: string }) => {
    const m = e.message ?? ''
    if (m.includes('link_domain_not_allowed')) return fail('domain', e.details ?? undefined)
    if (m.includes('invalid_link')) return fail('link_url')
    if (e.code === '42501') return fail('login')
    console.error('[books]', e)
    return fail('save')
}

export async function createBook(input: BookInput): Promise<BookResult> {
    const uid = await getCurrentUserId()
    if (!uid) return fail('login')
    const p = parse(input, uid)
    if (!p.ok) return p

    const sb = await createClient()
    const { count } = await sb.from('books').select('id', { count: 'exact', head: true }).eq('owner_id', uid)
    if ((count ?? 0) >= MAX_BOOKS_PER_USER) return fail('limit', String(MAX_BOOKS_PER_USER))

    const { data, error } = await sb
        .from('books')
        .insert({ owner_id: uid, ...p.row })
        .select('id')
        .single<{ id: string }>()
    if (error) return fromDb(error)
    return { ok: true, id: data.id }
}

export async function updateBook(id: string, input: BookInput): Promise<BookResult> {
    if (!UUID.test(id)) return fail('not_found')
    const uid = await getCurrentUserId()
    if (!uid) return fail('login')
    const p = parse(input, uid)
    if (!p.ok) return p

    const sb = await createClient()
    const { data, error } = await sb
        .from('books')
        .update(p.row)
        .eq('id', id)
        .eq('owner_id', uid)
        .select('id')
        .maybeSingle<{ id: string }>()
    if (error) return fromDb(error)
    return data ? { ok: true, id: data.id } : fail('not_found')
}

export async function deleteBook(id: string): Promise<{ ok: boolean }> {
    if (!UUID.test(id)) return { ok: false }
    const uid = await getCurrentUserId()
    if (!uid) return { ok: false }
    const sb = await createClient()
    const { data, error } = await sb.from('books').delete().eq('id', id).eq('owner_id', uid).select('id')
    if (error) {
        console.error('[deleteBook]', error)
        return { ok: false }
    }
    return { ok: (data ?? []).length > 0 }
}

/** ผู้ใช้ส่งร้านที่ยังไม่รองรับเข้าคิวให้แอดมินตรวจ */
export async function requestBookDomain(rawUrl: string): Promise<{ ok: true } | { ok: false; error: 'login' | 'invalid' | 'rate' | 'fail' }> {
    const uid = await getCurrentUserId()
    if (!uid) return { ok: false, error: 'login' }
    const url = normalizeUrl(rawUrl)
    const host = url ? hostOf(url)?.replace(/^www\./, '') : null
    // โดเมนจริงเท่านั้น: TLD เป็นตัวอักษร (ตัด IPv4 / 0x7f.1 ออก; IPv6 ถูกตัดที่ normalizeUrl อยู่แล้ว)
    if (!url || !host || !/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host)) {
        return { ok: false, error: 'invalid' }
    }
    const sb = await createClient()
    const { error } = await sb.from('book_domain_requests').insert({ requested_by: uid, domain: host, url: url.slice(0, 500) })
    if (!error) return { ok: true }
    if (error.code === '23505') return { ok: true } // เคยส่งไว้แล้ว ถือว่าสำเร็จ
    if (error.message?.includes('rate_limited')) return { ok: false, error: 'rate' }
    console.error('[requestBookDomain]', error)
    return { ok: false, error: 'fail' }
}
