'use client'
import { useEffect, useRef, type ReactNode } from 'react'

/**
 * นามบัตรผู้เขียน "Encore Pass" v2
 * - เมาส์จริง: เอียง 3D + ส่ง --mx/--my (จุดแฟลร์/ไฮไลต์) และ --tx/--ty (parallax -1..1)
 * - เขียน style ผ่าน requestAnimationFrame (1 ครั้ง/เฟรม ไม่ว่า pointermove จะยิงถี่แค่ไหน)
 * - data-ready : JS พร้อม → CSS ซ่อนเนื้อหารอฉากเปิดตัว (ไม่มี JS = เห็นปกติ)
 * - data-inview: เข้าจอครั้งแรก → เล่นฉากเปิดตัว + แฟลร์กวาดผ่านครั้งเดียว (มือถือไม่มีเมาส์ก็ยังเห็น)
 * - data-live  : อยู่ในจอตอนนี้ → อนิเมชันวนเล่น / ออกจอ → หยุด
 */
export function NameCard({ children }: { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    const raf = useRef(0)
    const pending = useRef<PointerEvent | React.PointerEvent | null>(null)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        el.dataset.ready = ''
        if (typeof IntersectionObserver === 'undefined') {
            el.dataset.inview = ''
            el.dataset.live = ''
            return
        }
        const io = new IntersectionObserver(
            ([e]) => {
                if (e.isIntersecting) {
                    el.dataset.inview = ''
                    el.dataset.live = ''
                } else {
                    delete el.dataset.live
                }
            },
            { threshold: 0.3 },
        )
        io.observe(el)
        return () => {
            io.disconnect()
            cancelAnimationFrame(raf.current)
        }
    }, [])

    const flush = () => {
        raf.current = 0
        const el = ref.current
        const e = pending.current
        if (!el || !e) return
        const r = el.getBoundingClientRect()
        const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
        const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
        const s = el.style
        s.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
        s.setProperty('--my', `${(y * 100).toFixed(1)}%`)
        s.setProperty('--rx', `${((0.5 - y) * 8).toFixed(2)}deg`)
        s.setProperty('--ry', `${((x - 0.5) * 11).toFixed(2)}deg`)
        s.setProperty('--tx', `${((x - 0.5) * 2).toFixed(3)}`)
        s.setProperty('--ty', `${((y - 0.5) * 2).toFixed(3)}`)
        el.dataset.active = ''
    }

    const move = (e: React.PointerEvent) => {
        if (e.pointerType !== 'mouse') return
        pending.current = e
        if (!raf.current) raf.current = requestAnimationFrame(flush)
    }

    const leave = () => {
        const el = ref.current
        if (!el) return
        cancelAnimationFrame(raf.current)
        raf.current = 0
        pending.current = null
        delete el.dataset.active
            ;['--mx', '--my', '--rx', '--ry', '--tx', '--ty'].forEach((k) => el.style.removeProperty(k))
    }

    return (
        <div ref={ref} onPointerMove={move} onPointerLeave={leave} className="namecard">
            {children}
        </div>
    )
}