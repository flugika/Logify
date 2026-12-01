'use client'
import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react'

/** เอียงเล่มตามเมาส์ + แสงสะท้อนวิ่งตามเมาส์ (เฉพาะเมาส์ละเอียด และไม่ได้ขอลดการเคลื่อนไหว) ใช้ตัวแปร --rx/--ry/--mx/--my กับ .bk3d-tilt / .bk3d-sheen ที่มีอยู่แล้ว */
export function BookTilt({ children, className = '' }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null)
  const can = useRef(false)

  useEffect(() => {
    can.current = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches
  }, [])

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = root.current
    if (!el || !can.current || e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    el.dataset.active = ''
    el.style.setProperty('--ry', `${((x - 0.5) * 16).toFixed(2)}deg`)
    el.style.setProperty('--rx', `${((0.5 - y) * 12).toFixed(2)}deg`)
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
    el.style.setProperty('--sx', `${((0.5 - x) * 28).toFixed(1)}px`) // เงาหนีไปด้านตรงข้าม
  }
  const leave = () => {
    const el = root.current
    if (!el) return
    delete el.dataset.active
    for (const p of ['--rx', '--ry', '--mx', '--my', '--sx']) el.style.removeProperty(p)
  }

  return (
    <div ref={root} className={`bk3d bk-hero-stage ${className}`} onPointerMove={move} onPointerLeave={leave}>
      <span className="bk3d-shadow" aria-hidden="true" />
      <div className="bk3d-tilt">
        <div className="bk3d-land">
          {children}
          <span className="bk3d-sheen" aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
