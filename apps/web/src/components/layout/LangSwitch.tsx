'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import type { Locale } from '@/lib/i18n'

// สลับภาษาโดยคงหน้าเดิมไว้: /th/a/my-story?tab=latest#x → /en/a/my-story?tab=latest#x
export function LangSwitch({ locale }: { locale: Locale }) {
    const pathname = usePathname() // เช่น /th/a/my-story
    const router = useRouter()
    const other: Locale = locale === 'th' ? 'en' : 'th'
    const seg = pathname.split('/')
    seg[1] = other
    const path = seg.join('/') || `/${other}`

    const onClick = (e: React.MouseEvent) => {
        e.preventDefault() // อ่าน query/hash ฝั่ง client ตอนกด เลยไม่ต้องใช้ useSearchParams (กัน Suspense warning)
        document.cookie = `locale=${other}; path=/; max-age=31536000; samesite=lax` // จำภาษาที่เลือกไว้ใช้ตอนเข้าที่ "/"
        router.push(`${path}${location.search}${location.hash}`)
    }

    // ปุ่มรอง: ใช้ btn-ghost แต่ซ่อนเส้นขอบ (border-transparent เป็น utility จึงชนะ border-color ตอน hover)
    return (
        <Link href={path} onClick={onClick} hrefLang={other} lang={other}
            className="btn btn-ghost btn-sm border-transparent uppercase" aria-label={other === 'en' ? 'Switch to English' : 'สลับเป็นภาษาไทย'}>
            {other}
        </Link>
    )
}