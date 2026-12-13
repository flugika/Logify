import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeNext } from '@/lib/auth/safe-next'

/**
 * แลก code (ยืนยันอีเมล / รีเซ็ตรหัสผ่าน / OAuth) เป็น session
 * redirect ไปที่ NEXT_PUBLIC_SITE_URL เท่านั้น ไม่เชื่อ x-forwarded-host / Origin ที่ปลอมได้
 */
export async function GET(req: Request) {
    const url = new URL(req.url)
    const site = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || url.origin).replace(/\/+$/, '')
    const code = url.searchParams.get('code')
    const rawNext = url.searchParams.get('next')
    const locale = /^\/en(?=[/?#]|$)/.test(rawNext ?? '') ? 'en' : 'th'
    const next = safeNext(rawNext, locale)

    if (code) {
        try {
            const sb = await createClient()
            const { error } = await sb.auth.exchangeCodeForSession(code)
            if (!error) return NextResponse.redirect(`${site}${next}`)
        } catch (e) {
            console.error('[auth/callback] exchange failed', e)
        }
    }
    // ไม่มี code หรือแลกไม่สำเร็จ (ลิงก์หมดอายุ/ใช้แล้ว/ผู้ใช้กดยกเลิก OAuth): ไปหน้าล็อกอินพร้อม error
    // ค่าคงที่เสมอ ไม่ส่งข้อความจาก Supabase หรือจาก query กลับไปที่หน้า
    return NextResponse.redirect(`${site}/${locale}/login?error=auth`)
}