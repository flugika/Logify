import { createHash } from 'node:crypto'
import { headers } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUserId } from '@/lib/auth/session'

/**
 * ตัวตนผู้เรียก + ตัวจำกัดความถี่ (ใช้ทั้ง server actions และ route handler)
 * - ล็อกอิน = u:<id>; ไม่ล็อกอิน = a:<แฮช IP+salt> (ไม่เก็บ IP ดิบ)
 *   ตั้งใจ "ไม่รวม User-Agent" ในแฮช: ถ้ารวม แค่สลับ UA ก็ได้ตัวตนใหม่ → ปั๊มยอด/เลี่ยงลิมิตได้
 *   ข้อแลก: คนหลายคนหลัง NAT เดียวกัน (มหาวิทยาลัย/ออฟฟิศ) ถูกนับเป็นคนเดียวในสถิติ "คนไม่ซ้ำ"
 * - IP อ่านจาก header ที่แพลตฟอร์มเติมให้ (Vercel: x-vercel-forwarded-for / x-real-ip) ก่อน x-forwarded-for
 *   ถ้าไม่ได้อยู่หลัง proxy ที่เชื่อถือได้ header พวกนี้ปลอมได้ — ต้องตั้ง proxy ให้เขียนทับ
 */
export function clientIp(h: Headers): string {
    return (h.get('x-vercel-forwarded-for') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? '').trim()
}

export async function actorKey(): Promise<string> {
    const uid = await getCurrentUserId()
    if (uid) return `u:${uid}`
    const salt = process.env.SHARE_STATS_SALT
    if (!salt && process.env.NODE_ENV === 'production') throw new Error('SHARE_STATS_SALT is not set')
    const ip = clientIp(await headers())
    return `a:${createHash('sha256').update(`${ip}|${salt ?? 'logify-dev'}`).digest('hex').slice(0, 32)}`
}

/** [จำนวนครั้งสูงสุด, ช่วงเวลา(วินาที)] ต่อผู้เรียก */
export const LIMITS = {
    preview: [60, 60],   // พรีวิวในหน้าแชร์ (ลากสไลเดอร์/สลับสไตล์ถี่ได้ แต่มีเพดาน)
    download: [12, 60],
    hd: [5, 60],         // 2× หนักกว่า
    og: [120, 60],       // crawler / รูปพรีวิวลิงก์ (ปกติถูกแคชที่ CDN ไม่ถึงตรงนี้)
    link: [12, 60],      // สร้างลิงก์สั้น
    track: [40, 60],     // บันทึกสถิติ
    view: [30, 60],      // บันทึกการเข้าชม/ความคืบหน้าการอ่าน
    preset: [10, 60],
} as const
export type LimitScope = keyof typeof LIMITS

/**
 * ตรวจ+นับ 1 ครั้งในหน้าต่างเวลา (นับที่ DB รวมทุก instance — ใช้ได้กับ serverless)
 * คืนจำนวนวินาทีที่ต้องรอ (0 = ผ่าน) — ถ้า DB ล้มเหลวให้ "ผ่าน" (ไม่ให้ฟีเจอร์พังเพราะตัวนับ) แต่ log ไว้
 * เรียก RPC ผ่าน service role (share_rate_hit ถูกถอนสิทธิ์ของ anon/authenticated แล้ว กันคนยิงเผาโควตาของคนอื่น)
 */
export async function rateHit(scope: LimitScope, actor?: string): Promise<number> {
    try {
        const [limit, win] = LIMITS[scope]
        const sb = createAdminClient()
        const { data, error } = await sb.rpc('share_rate_hit', { p_key: `${scope}:${actor ?? (await actorKey())}`, p_limit: limit, p_window: win })
        if (error) { console.error('[rateHit]', error.message); return 0 }
        return typeof data === 'number' ? data : 0
    } catch (e) {
        console.error('[rateHit]', e)
        return 0
    }
}
