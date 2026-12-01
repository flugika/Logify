'use client'
import { useEffect, useRef, type ComponentPropsWithoutRef, type PointerEvent } from 'react'

const MAX_DEG = 6

/**
 * <article> ของ StoryTile ที่ทำให้ "ปก" ([data-tilt]) เอียง 3D ตามเมาส์ + แสง sheen วิ่งตาม cursor
 * - ฟัง pointer ที่ article เพราะลิงก์ของการ์ด (after:inset-0) ทับปกอยู่ event จึงไม่ลงถึงปก
 * - เฉพาะเมาส์จริง (hover:hover + pointer:fine) และไม่เปิด reduced-motion; มือถือ/ทัช = นิ่งเหมือนเดิม
 * - ไม่ re-render React เลย: เขียน CSS variable ตรงที่ element ผ่าน requestAnimationFrame
 */
export function TiltArticle({ children, ...rest }: ComponentPropsWithoutRef<'article'>) {
  const ref = useRef<HTMLElement>(null)
  const raf = useRef(0)
  const enabled = useRef(false)

  useEffect(() => {
    const mq = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    const sync = () => { enabled.current = mq.matches }
    sync()
    mq.addEventListener('change', sync)
    return () => { mq.removeEventListener('change', sync); cancelAnimationFrame(raf.current) }
  }, [])

  const target = () => ref.current?.querySelector<HTMLElement>('[data-tilt]') ?? null

  function reset() {
    cancelAnimationFrame(raf.current)
    const el = target()
    if (!el) return
    for (const k of ['--rx', '--ry', '--mx', '--my']) el.style.removeProperty(k)
    el.removeAttribute('data-active')
  }

  function move(e: PointerEvent<HTMLElement>) {
    if (!enabled.current || e.pointerType !== 'mouse') return
    const root = ref.current
    const el = target()
    if (!root || !el) return
    const { clientX, clientY } = e
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => {
      // ใช้ตำแหน่งก่อน transform (offset*) กันค่าสั่นจาก bounding box ที่เปลี่ยนตามการเอียง
      const a = root.getBoundingClientRect()
      const x = (clientX - a.left - el.offsetLeft) / el.offsetWidth
      const y = (clientY - a.top - el.offsetTop) / el.offsetHeight
      if (x < 0 || x > 1 || y < 0 || y > 1) { reset(); return } // เมาส์อยู่ที่ข้อความใต้ปก → ปกกลับนิ่ง
      el.style.setProperty('--rx', `${((0.5 - y) * 2 * MAX_DEG).toFixed(2)}deg`)
      el.style.setProperty('--ry', `${((x - 0.5) * 2 * MAX_DEG).toFixed(2)}deg`)
      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
      el.setAttribute('data-active', '')
    })
  }

  return (
    <article {...rest} ref={ref} onPointerMove={move} onPointerLeave={reset}>
      {children}
    </article>
  )
}
