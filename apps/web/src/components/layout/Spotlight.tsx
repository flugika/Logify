'use client'
import type { PointerEvent, ReactNode } from 'react'

/**
 * ตัวห่อกลุ่มการ์ดลิงก์ในฟุตเตอร์: ส่งพิกัดเมาส์ให้ทุกการ์ดเป็น --mx/--my
 * เพื่อให้ CSS วาดแสงตามเมาส์ (การ์ดข้างเคียงเรืองจางๆ การ์ดที่เมาส์อยู่เรืองชัด)
 * ทำเฉพาะเมาส์ — จอสัมผัสไม่มี hover จึงไม่ต้องคำนวณ
 */
export function Spotlight({ children, className, item = '.ft-tile' }: {
  children: ReactNode
  className?: string
  item?: string
}) {
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    e.currentTarget.querySelectorAll<HTMLElement>(item).forEach((el) => {
      const r = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${e.clientX - r.left}px`)
      el.style.setProperty('--my', `${e.clientY - r.top}px`)
    })
  }
  return <div className={className} onPointerMove={move}>{children}</div>
}
