'use server'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isLocale, type Locale } from '@/lib/i18n'

export type ResetRequestResult =
    | { ok: true }
    | { ok: false; error: 'invalid_email' | 'rate_limited' }

type Admin = ReturnType<typeof createAdminClient>

const WINDOW_S = 3600
const MAX_PER_IP = 10       // ต่อ IP ทุกอีเมลรวมกัน
const MAX_UNKNOWN_IP = 100  // อ่าน IP ไม่ได้ = ทุกคนใช้ถังเดียวกัน จึงให้เพดานสูงกว่า
const MAX_PER_IP_EMAIL = 2  // ต่อ IP + อีเมล (ไม่ผูกอีเมลอย่างเดียว กันคนแปลกหน้าล็อกการกู้รหัสของคนอื่น)
const MAX_IP_LEN = 64       // IPv6 ยาวสุด 45; header มาจากผู้ใช้ได้ จึงจำกัดไม่ให้ขยายคีย์ของตัวจำกัดอัตรา

async function allowed(admin: Admin | null, key: string, max: number) {
    // admin = null: สร้าง client ไม่ได้ (เช่น ไม่มี service key) → fail open เหมือนกรณีตัวจำกัดล้มเหลว
    if (!admin) return true
    try {
        const { data, error } = await admin.rpc('check_rate_limit', {
            p_key: key, p_max: max, p_window_seconds: WINDOW_S,
        })
        if (!error) return data === true
        console.error('[reset] rate limit check failed', error)
    } catch (e) {
        console.error('[reset] rate limit check failed', e)
    }
    // fail open เหมือน login(): ตัวจำกัดล้มเหลวไม่ควรทำให้ทุกคนกู้รหัสไม่ได้
    return true
}

/**
 * ขออีเมลตั้งรหัสผ่านใหม่ (ฝั่ง server)
 * - จำกัดอัตราก่อนเรียก Supabase เพื่อไม่ให้คนแปลกหน้าเผาโควตาอีเมลของโปรเจกต์
 * - การนับใช้กับทุกอีเมลเท่ากัน (ไม่ว่ามีบัญชีหรือไม่) จึงบอก rate_limited ได้โดยไม่เปิดเผยว่าอีเมลนั้นมีในระบบ
 * - ผลจาก Supabase ไม่ถูกส่งกลับ: สำเร็จ/ไม่มีบัญชี/ส่งไม่ออก ตอบ { ok: true } เหมือนกันหมด
 */
export async function requestPasswordReset(emailInput: string, locale: string, captchaToken?: string): Promise<ResetRequestResult> {
    const email = String(emailInput ?? '').trim().toLowerCase()
    if (!email || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) {
        return { ok: false, error: 'invalid_email' }
    }
    const loc: Locale = isLocale(locale) ? locale : 'th'

    const h = await headers()
    const ip = (
        h.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
        || h.get('x-real-ip')?.trim()
        || h.get('x-forwarded-for')?.split(',')[0]?.trim()
        || 'unknown'
    ).slice(0, MAX_IP_LEN)

    let admin: Admin | null = null
    try { admin = createAdminClient() } catch (e) { console.error('[reset] admin client unavailable', e) }

    if (
        !(await allowed(admin, `reset:ip:${ip}`, ip === 'unknown' ? MAX_UNKNOWN_IP : MAX_PER_IP)) ||
        !(await allowed(admin, `reset:ipemail:${ip}:${email.slice(0, 100)}`, MAX_PER_IP_EMAIL))
    ) {
        return { ok: false, error: 'rate_limited' }
    }

    // ห้ามสร้าง origin จาก header ของคำขอ (ปลอมได้) ใช้ค่าที่ตั้งไว้เท่านั้น
    const site = process.env.NEXT_PUBLIC_SITE_URL?.trim()
    if (!site && process.env.NODE_ENV === 'production') {
        console.error('[reset] NEXT_PUBLIC_SITE_URL is not set')
        return { ok: true }   // ตอบเหมือนปกติ ไม่เปิดเผยการตั้งค่าผิด
    }
    const origin = (site || 'http://localhost:3000').replace(/\/+$/, '')
    const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(`/${loc}/reset-password`)}`

    // ใช้ client ที่ผูก cookies: code verifier (PKCE) ถูกเก็บลง cookie จาก action นี้เลย
    // ล้มเหลวทุกแบบตอบเหมือนสำเร็จ (กัน 500 ที่แยกแยะได้จากกรณีปกติ)
    try {
        const sb = await createClient()
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo, captchaToken })
        if (error) console.error('[reset] resetPasswordForEmail failed', error.message)
    } catch (e) {
        console.error('[reset] resetPasswordForEmail threw', e instanceof Error ? e.message : e)
    }

    return { ok: true }
}