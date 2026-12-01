'use client'
import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { useCoverPalette } from '../lib/coverPalette'

/**
 * ย้อมทั้งหน้าด้วยสีเด่นของปก (ตั้ง --mood-rgb / --mood-rgb-2 ให้ลูกทุกตัวใช้ + แสง ambient ของพื้นหลังเว็บ)
 * ปกขาวดำ/โหลดสีไม่ได้ = ไม่ตั้งอะไร ทุกอย่างถอยไปใช้พาเลตต์แบรนด์เอง
 * ใช้ hook เดียวกับ BookForm จึงได้สีเดียวกับตอนที่ผู้เขียนสร้างหนังสือ
 */
export function BookMood({ src, children }: { src?: string | null; children: ReactNode }) {
  const palette = useCoverPalette(src ?? null)
  const style = palette
    ? ({ '--mood-rgb': palette.a, '--mood-rgb-2': palette.b } as CSSProperties)
    : undefined

  useEffect(() => {
    if (!palette) return
    const root = document.documentElement
    root.style.setProperty('--ambient-color', `rgb(${palette.a})`)
    root.style.setProperty('--ambient-color-2', `rgb(${palette.b})`)
    return () => {
      root.style.removeProperty('--ambient-color')
      root.style.removeProperty('--ambient-color-2')
    }
  }, [palette])

  return <div className="bk-page" style={style}>{children}</div>
}