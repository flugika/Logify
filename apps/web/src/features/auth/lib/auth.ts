'use server'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isLocale, type Locale } from '@/lib/i18n'
import { safeNext } from '@/lib/auth/safe-next'

export async function logout(locale: string) {
    const sb = await createClient()
    // local = ออกจากระบบเฉพาะอุปกรณ์นี้ (ค่าเริ่มต้นของ supabase-js คือ global = ออกทุกอุปกรณ์)
    await sb.auth.signOut({ scope: 'local' })
    // locale มาจาก client: ตรวจก่อนเอาไปต่อ path กัน open redirect (เช่น '/evil.com' -> '//evil.com')
    redirect(`/${isLocale(locale) ? locale : 'th'}`)
}

export type LoginResult =
    | { ok: true }
    | { ok: false; error: 'invalid_credentials' | 'rate_limited' | 'captcha_failed' }

type Admin = ReturnType<typeof createAdminClient>

const WINDOW_S = 600
const MAX_PER_IP = 30      // ต่อ IP ทุกบัญชีรวมกัน
const MAX_UNKNOWN_IP = 300 // อ่าน IP ไม่ได้ = ทุกคนใช้ถังเดียวกัน จึงให้เพดานสูงกว่า
const MAX_PER_IP_ID = 8    // ต่อ IP + ตัวระบุบัญชี (ไม่ใช้ตัวระบุอย่างเดียว เพราะจะเปิดช่องให้ล็อกบัญชีคนอื่นได้)
const MAX_IP_LEN = 64      // IPv6 ยาวสุด 45; header มาจากผู้ใช้ได้ จึงจำกัดไม่ให้ขยายคีย์ของตัวจำกัดอัตรา

async function allowed(admin: Admin | null, key: string, max: number) {
    // admin = null: สร้าง client ไม่ได้ → fail open เหมือนกรณีตัวจำกัดล้มเหลว
    if (!admin) return true
    try {
        const { data, error } = await admin.rpc('check_rate_limit', {
            p_key: key, p_max: max, p_window_seconds: WINDOW_S,
        })
        if (!error) return data === true
        console.error('[login] rate limit check failed', error)
    } catch (e) {
        console.error('[login] rate limit check failed', e)
    }
    // fail open: ตัวจำกัดล้มเหลวไม่ควรทำให้ทุกคนล็อกอินไม่ได้ (Supabase Auth มี rate limit ของตัวเองอีกชั้น)
    return true
}

/**
 * ล็อกอินฝั่ง server ทั้งหมด:
 * - ตัวระบุที่เป็น username ถูกแปลงเป็นอีเมลที่นี่ ไม่ส่งอีเมลกลับ client (เดิม rpc ฝั่ง client คืนอีเมลจริงให้ใครก็ได้)
 * - ข้อผิดพลาดทุกกรณีคืนข้อความเดียวกัน ไม่บอกว่าบัญชีมีอยู่หรือไม่
 *   (ยกเว้น 429 จาก Supabase Auth -> rate_limited เพราะไม่เกี่ยวกับว่าบัญชีมีอยู่หรือไม่;
 *    email_not_confirmed ตั้งใจไม่แยก เพราะจะยืนยันว่าอีเมลนั้นมีบัญชี)
 * - สำเร็จ: redirect() จาก action นี้เลย (ไม่คืนค่ากลับ) เพื่อไม่ให้ Next re-render หน้า login
 *   ด้วย session ใหม่แล้วชนกับการนำทางฝั่ง client
 */
export async function login(
    identifier: string, password: string, next?: string, locale?: string, captchaToken?: string,
): Promise<LoginResult> {
    const bad: LoginResult = { ok: false, error: 'invalid_credentials' }
    const id = String(identifier ?? '').trim()
    const pw = String(password ?? '')
    if (!id || id.length > 254 || !pw || pw.length > 256) return bad

    const h = await headers()
    const ip = (
        h.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
        || h.get('x-real-ip')?.trim()
        || h.get('x-forwarded-for')?.split(',')[0]?.trim()
        || 'unknown'
    ).slice(0, MAX_IP_LEN)
    let admin: Admin | null = null
    try { admin = createAdminClient() } catch (e) { console.error('[login] admin client unavailable', e) }
    const idKey = id.toLowerCase().slice(0, 100)

    if (
        !(await allowed(admin, `login:ip:${ip}`, ip === 'unknown' ? MAX_UNKNOWN_IP : MAX_PER_IP)) ||
        !(await allowed(admin, `login:ipid:${ip}:${idKey}`, MAX_PER_IP_ID))
    ) {
        return { ok: false, error: 'rate_limited' }
    }

    let email = id.toLowerCase()
    let noUser = false
    if (!id.includes('@')) {
        // แปลง username -> อีเมลไม่ได้ (ไม่มี admin client / rpc ล้ม) = ตอบเหมือนรหัสผิด
        if (!admin) return bad
        try {
            const { data, error } = await admin.rpc('resolve_login_identifier', { p_identifier: id })
            if (error) return bad
            // ไม่พบ username: ยังเรียก signIn ด้วยอีเมลที่ไม่มีจริง ให้เวลาและคำตอบใกล้เคียงกรณีรหัสผิด
            noUser = !data
            email = data ? String(data) : 'no-such-user@invalid.invalid'
        } catch (e) {
            console.error('[login] resolve identifier failed', e)
            return bad
        }
    }

    // ใช้ client ที่ผูก cookies: session ถูกเขียนลง cookie จาก server action นี้เลย
    const sb = await createClient()
    const { error } = await sb.auth.signInWithPassword({
        email,
        password: pw,
        options: { captchaToken }
    })

    if (error) {
        console.error('[login] Supabase auth failed:', {
            message: error.message,
            status: error.status,
            code: error.code,
            hasCaptchaToken: Boolean(captchaToken),
        })
        if (error.code === 'captcha_failed') return { ok: false, error: 'captcha_failed' }
        if (error.status === 429 || error.code === 'over_request_rate_limit') return { ok: false, error: 'rate_limited' }
        return bad
    }
    if (noUser) return bad

    // locale และ next มาจาก client: ตรวจก่อนใช้ (safeNext กัน open redirect)
    const loc: Locale = isLocale(String(locale)) ? (locale as Locale) : 'th'
    redirect(safeNext(next, loc))
}