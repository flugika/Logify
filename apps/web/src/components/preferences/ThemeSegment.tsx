'use client'
import { useSyncExternalStore } from 'react'

export type Theme = 'system' | 'light' | 'dark'
const order: Theme[] = ['system', 'light', 'dark']

type Labels = { system: string; light: string; dark: string; theme: string }

/**
 * ธีมที่ใช้อยู่จริง = attribute data-theme บน <html> (คงอยู่ข้ามหน้า) ไม่ใช่ prop จาก layout
 * เดิมเก็บใน useState(initial) และ initial มาจาก layout ที่ render ครั้งเดียวตอนโหลดหน้า
 * พอเมนูถูกปิด/เปิดใหม่ (ปุ่มถูก mount ใหม่) จึงกลับไปโชว์ค่าเก่า
 */
const subscribe = (cb: () => void) => {
  const mo = new MutationObserver(cb)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => mo.disconnect()
}
const read = (): Theme => {
  const t = document.documentElement.dataset.theme
  return t === 'light' || t === 'dark' ? t : 'system'
}

export function ThemeSegment({ initial, labels }: { initial: Theme; labels: Labels }) {
  const theme = useSyncExternalStore(subscribe, read, () => initial)

  const apply = (n: Theme) => {
    if (n === theme) return
    document.cookie = `theme=${n}; path=/; max-age=31536000; samesite=lax`
    if (n === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', n)
    // MutationObserver จะทำให้ปุ่มอัปเดตเอง
  }

  return (
    <div role="radiogroup" aria-label={labels.theme} className="inline-flex rounded-full bg-chip/40 p-0.5 text-xs">
      {order.map(o => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={theme === o}
          onClick={() => apply(o)}
          className={`rounded-full px-2.5 py-1 transition-[background-color,color,transform] duration-150 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${theme === o ? 'bg-surface font-medium shadow-sm' : 'text-text/70 hover:bg-text/10 hover:text-text'
            }`}
        >
          {labels[o]}
        </button>
      ))}
    </div>
  )
}