'use server'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isLocale, type Locale } from '@/lib/i18n'

export type ResetRequestResult =
    | { ok: true }
    | { ok: false; error: 'invalid_email' | 'rate_limited' }

const WINDOW_S = 3600
const MAX_PER_IP = 10       // ต่อ IP ทุกอีเมลรวมกัน
const MAX_PER_IP_EMAIL = 2  // ต่อ IP + อีเมล (ไม่ผูกอีเมลอย่างเดียว กันคนแปลกหน้าล็อกการกู้รหัสของคนอื่น)

async function allowed(admin: ReturnType<typeof createAdminClient>, key: string, max: number) {
    const { data, error } = await admin.rpc('check_rate_limit', {
        p_key: key, p_max: max, p_window_seconds: WINDOW_S,
    })
    if (error) {
        // fail open เหมือน login(): ตัวจำกัดล้มเหลวไม่ควรทำให้ทุกคนกู้รหัสไม่ได้
        console.error('[reset] rate limit check failed', error)
        return true
    }
    return data === true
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
    const ip = (h.get('x-vercel-forwarded-for') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? '').trim() || 'unknown'
    const admin = createAdminClient()

    if (
        !(await allowed(admin, `reset:ip:${ip}`, MAX_PER_IP)) ||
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
    const sb = await createClient()
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo, captchaToken })
    if (error) console.error('[reset] resetPasswordForEmail failed', error.message)

    return { ok: true }
}
