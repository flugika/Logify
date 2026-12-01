import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { needsAuth } from '@/lib/auth/access'

const LOCALES = ['th', 'en'] as const
const DEFAULT_LOCALE = 'th'

// มี cookie session ของ Supabase ไหม (ชื่อ sb-<ref>-auth-token หรือ .0/.1 เมื่อถูกแบ่งก้อน)
// ไม่มี = ไม่ได้ล็อกอิน ไม่ต้องยิงไป Supabase Auth เพื่อถามอีก
const hasSessionCookie = (req: NextRequest) =>
  req.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'))

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  // 1. Localization: path ที่ยังไม่มี locale redirect ทันที (ไม่ต้องรอ auth เลย)
  const hasLocale = LOCALES.some(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`)
  )

  if (!hasLocale) {
    const acceptLanguage = req.headers.get('accept-language')?.toLowerCase() ?? ''
    const saved = req.cookies.get('locale')?.value
    const targetLocale =
      saved === 'en' || saved === 'th'
        ? saved
        : acceptLanguage.startsWith('en') ? 'en' : DEFAULT_LOCALE

    const url = req.nextUrl.clone()
    url.pathname = `/${targetLocale}${pathname === '/' ? '' : pathname}`
    return NextResponse.redirect(url)
  }

  let res = NextResponse.next({ request: req })

  // 2. Supabase Auth Integration (Refresh session)
  let user: { id: string } | null = null
  if (hasSessionCookie(req)) {
    const sb = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll: () => req.cookies.getAll(),
          setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
            list.forEach(({ name, value }) => req.cookies.set(name, value))
            res = NextResponse.next({ request: req })
            list.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
          },
        },
      }
    )

    // สำคัญ: ถ้ามี session ต้องเรียก getUser() เพื่อให้ token ถูก refresh และอัปเดต cookies
    const { data } = await sb.auth.getUser()
    user = data.user
  }

  // 3. Access control: ด่านแรกเช็กแค่ "ต้อง login ไหม" จากทะเบียนกลาง lib/access.ts
  //    role และ feature ไม่เช็กที่นี่ (ต้องยิง DB) ให้หน้า/layout/action/RLS เช็กเอง
  const segments = pathname.split('/') // /en/write/x -> ['', 'en', 'write', 'x']
  const locale = segments[1]
  const rest = segments.slice(2).join('/')
  if (!user && needsAuth(rest)) {
    const url = req.nextUrl.clone()
    url.pathname = `/${locale}/login`
    url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`

    const redirectRes = NextResponse.redirect(url)
    // ผสาน cookies จาก Supabase Auth (เช่น cookie ที่ถูกล้างตอน token หมดอายุ) เข้า redirect ป้องกัน auth state หาย
    res.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
    return redirectRes
  }

  return res
}

export const config = {
  matcher: [
    // ข้าม: _next, api, auth callback, .well-known, และทุก path ที่มีนามสกุลไฟล์
    '/((?!_next/|api/|auth/|\\.well-known/|.*\\..*).*)',
  ],
}