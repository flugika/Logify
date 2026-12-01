'use client'
import { useEffect } from 'react'

/** ตั้งสีพื้นหลัง ambient ของทั้งหน้าตามสีประจำตัวนักเขียน (ใช้ตัวแปรเดียวกับ AmbientFeed) */
export function ProfileAmbient({ a, b }: { a: string; b: string }) {
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--ambient-color', `rgb(var(${a}))`)
    root.style.setProperty('--ambient-color-2', `rgb(var(${b}))`)
    return () => {
      root.style.removeProperty('--ambient-color')
      root.style.removeProperty('--ambient-color-2')
    }
  }, [a, b])
  return null
}
