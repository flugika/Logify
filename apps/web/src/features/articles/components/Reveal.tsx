'use client'
import { useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * Scroll reveal: fade + slide-up + scale เล็กน้อย เมื่อเลื่อนมาถึง
 * - SSR ออกมา "มองเห็นปกติ" (ไม่มี JS ก็ไม่หาย) แล้วซ่อนใน useLayoutEffect ก่อน paint จึงไม่กะพริบ
 * - ใช้ attribute data-reveal แทน state → ไม่ re-render
 * - ปิดเองเมื่อ prefers-reduced-motion
 * - index ใช้ stagger ตามคอลัมน์ (0,1,2 → 0/90/180ms)
 */
export function Reveal({ children, className = '', index = 0 }: { children: ReactNode; className?: string; index?: number }) {
    const ref = useRef<HTMLDivElement>(null)

    useLayoutEffect(() => {
        const el = ref.current
        if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        el.dataset.reveal = 'hidden'
        const io = new IntersectionObserver(
            ([e]) => {
                if (e.isIntersecting) {
                    el.dataset.reveal = 'shown'
                    io.disconnect()
                }
            },
            { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
        )
        io.observe(el)
        return () => io.disconnect()
    }, [])

    return (
        <div ref={ref} className={className} style={{ ['--rd' as string]: `${(index % 3) * 90}ms` }}>
            {children}
        </div>
    )
}