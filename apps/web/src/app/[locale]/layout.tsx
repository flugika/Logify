import type { Metadata } from 'next'
import { Noto_Sans_Thai, Noto_Serif_Thai } from 'next/font/google'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { TopBar } from '@/components/layout/TopBar'
import { ToastProvider } from '@/components/ui/Toast'
import { isLocale } from '@/lib/i18n'
import '../globals.css'
import { UnsavedChangesProvider } from '@/components/ui/UnsavedChangesGuard'
import { ThemeFavicon } from '@/components/preferences/ThemeFavicon'
import SmoothScroll from '@/components/layout/SmoothScroll'
import { Footer } from '@/components/layout/Footer'
import { PageScrollbar } from '@/components/ui/PageScrollbar'
import { ClientErrorReporter } from '@/features/errors/components/ClientErrorReporter'

const sans = Noto_Sans_Thai({ subsets: ['thai', 'latin'], variable: '--font-sans', display: 'swap' })
const serif = Noto_Serif_Thai({ subsets: ['thai', 'latin'], variable: '--font-serif', display: 'swap' })

/**
 * favicon ตามธีมตั้งแต่ HTML แรก:
 * - เลือกธีมเอง (light/dark) → ใช้ไอคอนของธีมนั้นเลย
 * - system → ให้เบราว์เซอร์เลือกด้วย media query
 * ต้องลบ src/app/favicon.ico ออก ไม่งั้น Next จะเติม <link rel="icon" href="/favicon.ico"> เองทุกหน้าแล้วทับไอคอนนี้
 *
 * metadataBase: ทำให้ URL ของ og:image (จาก opengraph-image.tsx) เป็น URL เต็ม ตั้ง NEXT_PUBLIC_SITE_URL ใน env ของ production
 */
export async function generateMetadata(): Promise<Metadata> {
  const c = (await cookies()).get('theme')?.value
  const light = { url: '/favicon/icon-light.png', type: 'image/png' }
  const dark = { url: '/favicon/icon-dark.png', type: 'image/png' }
  // โหมด system: Firefox ไม่รองรับ media บน <link rel="icon"> จึงใส่ไอคอนเดียวไว้ก่อน แล้วให้สคริปต์ใน <head> (FAVICON_SCRIPT) แก้ทันทีตาม OS
  const icon = [c === 'dark' ? dark : light]
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
    title: 'Logify',
    description: 'พื้นที่ของนักเขียน · A home for writers',
    icons: { icon },
  }
}

/**
 * รันใน <head> ก่อนเบราว์เซอร์ดึง favicon: เลือกไอคอนตาม data-theme หรือตาม OS (โหมด system)
 * แล้วเฝ้า <head> จนโหลดเสร็จ เผื่อ Next ใส่ <link rel="icon"> ตามมาทีหลัง
 */
const FAVICON_SCRIPT = `(function(){try{var d=document.documentElement,t=d.getAttribute('data-theme');var dark=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);var h='/favicon/icon-'+(dark?'dark':'light')+'.png';function fix(){document.querySelectorAll('link[rel~="icon"]').forEach(function(e){if(e.getAttribute('href')!==h){e.setAttribute('href',h);e.removeAttribute('sizes');e.setAttribute('type','image/png')}})}fix();var mo=new MutationObserver(fix);mo.observe(document.head,{childList:true,subtree:true});document.addEventListener('DOMContentLoaded',function(){fix();mo.disconnect()})}catch(e){}})();`

export default async function RootLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  const jar = await cookies()
  const c = jar.get('theme')?.value
  const theme = c === 'light' || c === 'dark' ? c : 'system'
  const autoplay = jar.get('autoplay')?.value === '1'

  return (
    <html lang={locale} data-scroll-behavior="smooth" data-theme={theme === 'system' ? undefined : theme} className={`${sans.variable} ${serif.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FAVICON_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <ClientErrorReporter />
        <ThemeFavicon />
        <SmoothScroll />
        <PageScrollbar />
        <UnsavedChangesProvider>
          <ToastProvider>
            <TopBar locale={locale} theme={theme} autoplay={autoplay} />
            <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
            <Footer locale={locale} />
          </ToastProvider>
        </UnsavedChangesProvider>
      </body>
    </html>
  )
}
