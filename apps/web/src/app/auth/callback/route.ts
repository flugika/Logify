import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeNext } from '@/lib/auth/safe-next'

/**
 * แลก code (ยืนยันอีเมล / รีเซ็ตรหัสผ่าน / OAuth) เป็น session
 * redirect ไปที่ NEXT_PUBLIC_SITE_URL เท่านั้น ไม่เชื่อ x-forwarded-host / Origin ที่ปลอมได้
 */
export async function GET(req: Request) {
    const url = new URL(req.url)
    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? url.origin).replace(/\/$/, '')
    const code = url.searchParams.get('code')
    const next = safeNext(url.searchParams.get('next'), 'th')

    if (code) {
        const sb = await createClient()
        const { error } = await sb.auth.exchangeCodeForSession(code)
        if (!error) return NextResponse.redirect(`${site}${next}`)
    }
    // ไม่มี code หรือแลกไม่สำเร็จ: กลับหน้าแรก (middleware เติม locale ให้)
    return NextResponse.redirect(`${site}/`)
}
