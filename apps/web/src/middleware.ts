import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { needsAuth } from '@/lib/auth/access'

const LOCALES = ['th', 'en'] as const
const DEFAULT_LOCALE = 'th'

// มี cookie session ของ Supabase ไหม (ชื่อ sb-<ref>-auth-token หรือ .0/.1 เมื่อถูกแบ่งก้อน)
// ไม่มี = ไม่ได้ล็อกอิน ไม่ต้องยิงไป Supabase Auth เพื่อถามอีก
const hasSessionCookie = (req: NextRequest) =>
  req.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'))

// ภาษาแรกที่เรารองรับ เรียงตาม q (q เท่ากันใช้ลำดับเดิม); ไม่มีเลย = ค่าเริ่มต้น
const preferredLocale = (header: string | null) =>
  (header ?? '')
    .split(',')
    .map((part) => {
      const [tag = '', ...params] = part.trim().toLowerCase().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      return { lang: tag.split('-')[0], q: q ? Number(q.slice(2)) : 1 }
    })
    .filter((x) => x.q > 0)
    .sort((a, b) => b.q - a.q)
    .map((x) => LOCALES.find((l) => l === x.lang))
    .find(Boolean) ?? DEFAULT_LOCALE

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  // 1. Localization: path ที่ยังไม่มี locale redirect ทันที (ไม่ต้องรอ auth เลย)
  const hasLocale = LOCALES.some(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`)
  )

  if (!hasLocale) {
    const saved = req.cookies.get('locale')?.value
    const targetLocale =
      saved === 'en' || saved === 'th'
        ? saved
        : preferredLocale(req.headers.get('accept-language'))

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
            // response ที่มี Set-Cookie ของ session ห้ามถูก cache ที่ CDN
            res.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0')
          },
        },
      }
    )

    // สำคัญ: ถ้ามี session ต้องเรียก getUser() เพื่อให้ token ถูก refresh และอัปเดต cookies
    try {
      const { data } = await sb.auth.getUser()
      user = data.user
    } catch (e) {
      // Auth ล่มไม่ควรลากหน้า public ล่มตาม; หน้า protected ยังถูกส่งไป login (fail closed)
      console.error('[middleware] getUser failed', e)
    }
  }

  // 3. Access control: ด่านแรกเช็กแค่ "ต้อง login ไหม" จากทะเบียนกลาง lib/access.ts
  //    role และ feature ไม่เช็กที่นี่ (ต้องยิง DB) ให้หน้า/layout/action/RLS เช็กเอง
  const segments = pathname.split('/') // /en/write/x -> ['', 'en', 'write', 'x']
  const locale = segments[1]
  const rest = segments.slice(2).join('/')
  if (user && (rest === 'login' || rest === 'signup')) {
    const url = req.nextUrl.clone()
    url.pathname = `/${locale}`
    url.search = ''
    const redirectRes = NextResponse.redirect(url)
    res.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
    const cache = res.headers.get('Cache-Control')
    if (cache) redirectRes.headers.set('Cache-Control', cache)
    return redirectRes
  }
  if (!user && needsAuth(rest)) {
    const url = req.nextUrl.clone()
    url.pathname = `/${locale}/login`
    url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`

    const redirectRes = NextResponse.redirect(url)
    // ผสาน cookies จาก Supabase Auth (เช่น cookie ที่ถูกล้างตอน token หมดอายุ) เข้า redirect ป้องกัน auth state หาย
    res.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
    const cache = res.headers.get('Cache-Control')
    if (cache) redirectRes.headers.set('Cache-Control', cache)
    return redirectRes
  }

  return res
}

export const config = {
  matcher: [
    // ข้าม: _next, api, auth callback, .well-known และไฟล์ static (ดูจากนามสกุลท้าย path เท่านั้น)
    // ห้ามข้ามทุก path ที่มีจุด: route แบบ dynamic เช่น /th/drafts/x.y ต้องผ่าน middleware
    '/((?!_next/|api/|auth/|\\.well-known/|.*\\.(?:ico|png|jpe?g|gif|webp|avif|svg|css|js|map|txt|xml|json|webmanifest|woff2?|ttf|otf|mp3|mp4|webm)$).*)',
  ],
}
