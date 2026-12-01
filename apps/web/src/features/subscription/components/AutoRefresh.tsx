'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** หลังจ่ายเงินเสร็จ webhook อาจมาช้าไม่กี่วินาที: รีเฟรชข้อมูลหน้าเป็นระยะ (สูงสุด 8 ครั้ง) จนสิทธิ์ขึ้น */
export function AutoRefresh({ everyMs = 2500, max = 8 }: { everyMs?: number; max?: number }) {
  const router = useRouter()
  useEffect(() => {
    let n = 0
    const id = setInterval(() => {
      n++
      router.refresh()
      if (n >= max) clearInterval(id)
    }, everyMs)
    return () => clearInterval(id)
  }, [router, everyMs, max])
  return null
}
