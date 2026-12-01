'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * เปลือกของ TopBar: ที่บนสุดเป็นแถบเต็มความกว้าง พอเลื่อนลงจะหดเป็นแคปซูลลอยกลางจอ
 * สไตล์ทั้งหมดอยู่ใน globals.css (บล็อก "Top bar" — คลาส .tb / .tb-bar / .tb-in)
 * - ใช้ IntersectionObserver กับ sentinel ที่หัวหน้า ไม่ฟัง scroll event
 *   (sentinel อ้างอิง body ซึ่งเป็น position: relative อยู่แล้ว จึงอยู่บนสุดของหน้าเสมอ)
 * - ความสูงของ <header> คงที่ (var(--tb-h)) เนื้อหาด้านล่างจึงไม่ขยับตอนแคปซูลหด
 */
export function TopBarShell({ children }: { children: ReactNode }) {
    const sentinel = useRef<HTMLDivElement>(null)
    const [scrolled, setScrolled] = useState(false)

    useEffect(() => {
        const el = sentinel.current
        if (!el || typeof IntersectionObserver === 'undefined') return
        const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting), { threshold: 0 })
        io.observe(el)
        return () => io.disconnect()
    }, [])

    return (
        <>
            <div ref={sentinel} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-6" />
            <header className="tb" data-scrolled={scrolled}>
                <div className="tb-bar">
                    <div className="tb-in">{children}</div>
                </div>
            </header>
        </>
    )
}