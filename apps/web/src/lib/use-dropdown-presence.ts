'use client'
import { useEffect, useState } from 'react'

/**
 * ให้ dropdown ที่ render ด้วย `{open && ...}` เล่น animation "ปิด" ได้ก่อนหายจาก DOM
 * - render  : ยังต้องวาดอยู่ไหม (เปิดอยู่ หรืออยู่ระหว่างเล่น animation ปิด)
 * - closing : กำลังปิด (ใส่ data-closing ให้ element เพื่อเล่น .dd-pop[data-closing])
 * ms ต้องมากกว่าเวลา dd-out ใน input-pill.css (.12s)
 *
 * วางที่ lib/use-dropdown-presence.ts
 */
export function useDropdownPresence(open: boolean, ms = 130) {
  const [mounted, setMounted] = useState(open)
  useEffect(() => {
    if (open) { setMounted(true); return }
    const id = window.setTimeout(() => setMounted(false), ms)
    return () => window.clearTimeout(id)
  }, [open, ms])
  return { render: open || mounted, closing: !open }
}
