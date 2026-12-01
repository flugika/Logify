'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

type Options = {
  /** ค่าปัจจุบันจาก URL (อ่านฝั่ง server แล้วส่งมา) */
  initial: string
  /** ชื่อ query param (ค่าเริ่มต้น 'q') */
  param?: string
  /** หน่วงก่อนอัปเดต URL หลังหยุดพิมพ์ (ms) */
  debounceMs?: number
  /** param ที่ต้องล้างเมื่อคำค้นเปลี่ยน เช่น เลขหน้า */
  resetParams?: string[]
}

/** hook ผูกช่องพิมพ์กับ ?q= ใน URL: ไม่มี UI ในตัว เอาไปประกอบกับ input หน้าตาแบบไหนก็ได้ */
export function useUrlQuery({ initial, param = 'q', debounceMs = 350, resetParams = ['page'] }: Options) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [value, setValue] = useState(initial)
  const [pending, start] = useTransition()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const inputRef = useRef<HTMLInputElement>(null)

  // ซิงก์เมื่อ URL เปลี่ยนจากที่อื่น (เช่น ลิงก์ "ล้างการค้นหา") แต่ไม่แตะตอนผู้ใช้กำลังพิมพ์
  useEffect(() => {
    if (document.activeElement !== inputRef.current) setValue(initial)
  }, [initial])

  useEffect(() => () => clearTimeout(timer.current), [])

  const push = (v: string) => {
    const q = v.trim()
    if ((params.get(param) ?? '') === q) return
    const next = new URLSearchParams(params.toString())
    if (q) next.set(param, q)
    else next.delete(param)
    resetParams.forEach((p) => next.delete(p))
    const qs = next.toString()
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }))
  }

  const onChange = (v: string) => {
    setValue(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => push(v), debounceMs)
  }

  const submit = () => {
    clearTimeout(timer.current)
    push(value)
  }

  const clear = () => {
    clearTimeout(timer.current)
    setValue('')
    push('')
    inputRef.current?.focus()
  }

  return { value, onChange, submit, clear, pending, inputRef }
}
