'use client'
import { useEffect, useRef, useState } from 'react'

/** ตัวเลขนับขึ้นจาก 0 เมื่อเลื่อนมาเห็น (เฉพาะค่า > 0 และไม่เปิด reduced-motion); SSR/ไม่มี JS = ค่าจริงเสมอ */
export function CountUp({ value, locale, duration = 900 }: { value: number; locale: string; duration?: number }) {
  const [n, setN] = useState(value)
  const ref = useRef<HTMLSpanElement>(null)
  const fmt = (x: number) => x.toLocaleString(locale === 'th' ? 'th-TH' : 'en-US')

  useEffect(() => {
    if (value <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(value); return }
    const el = ref.current
    if (!el) return
    let raf = 0
    const run = () => {
      const t0 = performance.now()
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / duration)
        setN(Math.round(value * (1 - Math.pow(1 - k, 3))))
        if (k < 1) raf = requestAnimationFrame(tick)
      }
      setN(0)
      raf = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); run() } })
    io.observe(el)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [value, duration])

  return (
    <span ref={ref}>
      <span aria-hidden>{fmt(n)}</span>
      <span className="sr-only">{fmt(value)}</span>
    </span>
  )
}
