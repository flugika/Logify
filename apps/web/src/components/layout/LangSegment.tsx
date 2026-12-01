'use client'
import { useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import type { Locale } from '@/lib/i18n'
import { useGuardedNavigation } from '@/components/ui/UnsavedChangesGuard'

// UserMenu อ่าน key นี้ตอน mount เพื่อเปิดเมนูค้างไว้หลังเปลี่ยน locale (layout ถูก remount)
export const MENU_REOPEN_KEY = 'userMenuReopenAt'

const langs: { code: Locale; label: string; name: string }[] = [
  { code: 'th', label: 'TH', name: 'ภาษาไทย' },
  { code: 'en', label: 'EN', name: 'English' },
]

// สลับภาษาโดยคงหน้าเดิมไว้: /th/a/my-story?tab=latest#x → /en/a/my-story?tab=latest#x
export function LangSegment({ locale, label }: { locale: Locale; label?: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [selected, setSelected] = useState<Locale>(locale) // optimistic: ไฮไลต์ทันที

  const guard = useGuardedNavigation()

  const go = (next: Locale) => {
    if (next === selected) return
    // หน้านี้มีข้อมูลที่ยังไม่บันทึก → ขึ้น modal ถามก่อน (ถ้าเลือกอยู่ต่อ ไม่มีอะไรเปลี่ยน)
    guard(() => {
      setSelected(next)

      const seg = pathname.split('/')
      seg[1] = next
      const path = seg.join('/') || `/${next}`

      document.cookie = `locale=${next}; path=/; max-age=31536000; samesite=lax`
      try { sessionStorage.setItem(MENU_REOPEN_KEY, String(Date.now())) } catch { }

      // อ่าน query/hash ตอนกด จึงไม่ต้องใช้ useSearchParams (กัน Suspense warning)
      startTransition(() => {
        router.push(`${path}${location.search}${location.hash}`, { scroll: false })
      })
    })
  }

  return (
    <div role="radiogroup" aria-label={label ?? 'Language'} className="inline-flex rounded-full bg-chip/40 p-0.5 text-xs">
      {langs.map(l => (
        <button
          key={l.code}
          type="button"
          role="radio"
          aria-checked={selected === l.code}
          lang={l.code}
          title={l.name}
          onClick={() => go(l.code)}
          className={`rounded-full px-2.5 py-1 transition-[background-color,color,transform] duration-150 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${selected === l.code ? 'bg-surface font-medium shadow-sm' : 'text-text/70 hover:bg-text/10 hover:text-text'
            }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  )
}