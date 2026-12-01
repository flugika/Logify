// วางที่ src/lib/daily.ts  (ไม่มี server-only ใช้ได้ทั้ง server และ client)

export type VinylTrack = {
    title: string
    artist: string | null
    videoId: string // YouTube video id (ฝังด้วย IFrame API)
    startSec: number // ท่อนที่เล่น (hook) เริ่ม
    endSec: number // ท่อนที่เล่น (hook) จบ
}
export type VinylData = { day: string; track: VinylTrack | null }

const TH_OFFSET_MS = 7 * 3600 * 1000 // ไทย UTC+7 ไม่มี DST

/** เวลาไทย (ใช้ getUTC* กับค่าที่ได้) คำนวณเองจาก UTC ไม่พึ่ง timezone ของเครื่อง/Vercel */
const thaiShift = (d: Date) => new Date(d.getTime() + TH_OFFSET_MS)
/** YYYY-MM-DD ตามเวลาไทย */
export const thaiDay = (d: Date = new Date()) => thaiShift(d).toISOString().slice(0, 10)
/** YYYYMM ตามเวลาไทย (ใช้เป็น seed สุ่มของเดือน) */
export const thaiMonthKey = (d: Date = new Date()) => thaiDay(d).slice(0, 7).replace('-', '')
/** วันที่ 1–31 ของเดือนตามเวลาไทย */
export const thaiDayOfMonth = (d: Date = new Date()) => Number(thaiDay(d).slice(8, 10))

/** hash 32 บิต (FNV-1a + murmur finalizer ให้กระจายตัวดี) */
export function hash32(s: string): number {
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i)
        h = Math.imul(h, 0x01000193) >>> 0
    }
    h ^= h >>> 16
    h = Math.imul(h, 0x85ebca6b) >>> 0
    h ^= h >>> 13
    h = Math.imul(h, 0xc2b2ae35) >>> 0
    h ^= h >>> 16
    return h >>> 0
}

/** เรียงแบบสุ่มที่ล็อกด้วย seed (เดือน + key ของรายการ): ทุกคนเห็นลำดับเดียวกันตลอดเดือน */
export function monthlyShuffle<T>(monthKey: string, items: T[], keyOf: (t: T) => string): T[] {
    return [...items].sort(
        (a, b) => hash32(`${monthKey}:${keyOf(a)}`) - hash32(`${monthKey}:${keyOf(b)}`) || keyOf(a).localeCompare(keyOf(b)),
    )
}

/** เลือกรายการของวัน: สลับตาม seed เดือน แล้วไล่ตามวันที่ (เกินจำนวนก็วนใหม่) */
export function pickItemForDay<T>(monthKey: string, dayOfMonth: number, items: T[], keyOf: (t: T) => string): T | null {
    if (!items.length) return null
    const order = monthlyShuffle(monthKey, items, keyOf)
    return order[(dayOfMonth - 1) % order.length]
}