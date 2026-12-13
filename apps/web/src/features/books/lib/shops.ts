// ฟังก์ชันบริสุทธิ์ (ใช้ได้ทั้ง server และ client) ห้าม import server-only
import { Book, BuyLink } from "../types"

export const MAX_BOOK_LINKS = 5
export const MAX_BOOKS_PER_ARTICLE = 3
export const MAX_BOOKS_PER_USER = 30
export const MAX_PRICE = 100_000

/** ร้านที่รองรับ: โหลดจากตาราง book_link_domains (DB เป็นตัวตัดสิน) */
export type Shop = { domain: string; label: string }

/** แปลงสิ่งที่ผู้ใช้วางให้เป็น URL https ที่สะอาด หรือ null ถ้าใช้ไม่ได้ */
export function normalizeUrl(raw: string): string | null {
    const s = raw.trim()
    if (!s || s.length > 500) return null
    // "amazon.com:443/x" ดูเหมือนมี scheme แต่จริง ๆ คือ host:port
    const hostPort = /^[a-z0-9-]+(\.[a-z0-9-]+)+:\d{1,5}(?=[/?#]|$)/i.test(s)
    try {
        const u = new URL(!hostPort && /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)
        if (u.protocol === 'http:') u.protocol = 'https:'
        if (u.protocol !== 'https:' || u.username || u.password) return null
        if (!/^[a-z0-9.-]+$/.test(u.hostname)) return null // กัน IDN/อักขระแปลก
        return u.toString()
    } catch {
        return null
    }
}

export const hostOf = (url: string): string | null => {
    try { return new URL(url).hostname.toLowerCase() } catch { return null }
}

export function matchShop(url: string, shops: readonly Shop[]): Shop | null {
    const host = hostOf(url)
    if (!host) return null
    return shops.find((s) => host === s.domain || host.endsWith(`.${s.domain}`)) ?? null
}

export type LinkCheck =
    | { kind: 'empty' }
    | { kind: 'bad' }
    | { kind: 'unsupported'; host: string; url: string }
    | { kind: 'ok'; url: string; shop: Shop }

export function checkLink(raw: string, shops: readonly Shop[]): LinkCheck {
    if (!raw.trim()) return { kind: 'empty' }
    const url = normalizeUrl(raw)
    if (!url) return { kind: 'bad' }
    const shop = matchShop(url, shops)
    return shop ? { kind: 'ok', url, shop } : { kind: 'unsupported', host: hostOf(url) ?? url, url }
}

/** ราคาที่ใช้โชว์บนการ์ด: ราคาอ้างอิงก่อน ไม่มีค่อยใช้ราคาต่ำสุดของร้าน */
export function priceOf(b: Pick<Book, 'price_thb' | 'buy_links'>): number | null {
    if (b.price_thb != null) return b.price_thb
    const ps = (b.buy_links ?? []).map((l: BuyLink) => l.price).filter((p): p is number => typeof p === 'number')
    return ps.length ? Math.min(...ps) : null
}

export function formatTHB(n: number, locale: 'th' | 'en'): string {
    return new Intl.NumberFormat(locale === 'th' ? 'th-TH' : 'en-US', {
        style: 'currency',
        currency: 'THB',
        maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
    }).format(n)
}

/** "249" / "1,249.50" → number | null (ว่าง = null, ผิดรูปแบบ = NaN) */
export function parsePrice(s: string): number | null {
    const raw = s.trim()
    // จุลภาคตามด้วย 1–2 หลัก = ทศนิยม ("249,50"); นอกนั้น = ตัวคั่นหลักพัน ("1,000")
    const t = /^\d+,\d{1,2}$/.test(raw) ? raw.replace(',', '.') : raw.replace(/,/g, '')
    if (!t) return null
    if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return Number.NaN // กัน 0x10, 1e3, -1, 1.2.3
    const n = Number(t)
    if (!Number.isFinite(n) || n > MAX_PRICE) return Number.NaN
    return Math.round(Number(`${t}e2`)) / 100 // ปัดแบบสตริง: 1.005 -> 1.01
}
