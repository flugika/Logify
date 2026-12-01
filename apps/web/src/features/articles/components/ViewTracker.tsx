'use client'
import { useEffect } from 'react'

const ENDPOINT = '/api/article-view'

/* ปรับพฤติกรรมได้ที่นี่ที่เดียว */
const TICK_MS = 1_000
const IDLE_MS = 30_000            // ไม่มี input นานกว่านี้ = ไม่ได้อ่านอยู่ หยุดนับเวลา
const MAX_SENDS = 4               // เพดานคำขอต่อการเปิดหน้า 1 ครั้ง (ไม่รวมคำขออ่านจบ)
const FLUSH_GAIN_MS = 5_000       // ตอนออกจากหน้า: ส่งเมื่อเวลาอ่านเพิ่มจากที่รายงานล่าสุดอย่างน้อยเท่านี้
const FLUSH_GAIN_PCT = 10         // หรือเลื่อนลึกขึ้นอย่างน้อยเท่านี้

/** เวลาที่ต้องอ่านก่อนนับ view: ตามความยาวเรื่อง 5–15 วินาที */
const countNeed = (min: number) => Math.min(15_000, Math.max(5_000, min * 6_000))
/** เกณฑ์ "อ่านจบ": ต้องตรงกับสูตรใน record_view (SQL) */
const finishNeed = (min: number) => Math.max(10_000, Math.round(min * 60_000 * 0.3))
/** เวลาอ่านสะสมสูงสุดที่ยังติดตามต่อ เกินนี้เลิกฟัง (กันแท็บที่ถูกใช้งานค้างยาว) */
const activeCap = (min: number) => Math.min(30 * 60_000, Math.max(5 * 60_000, min * 4 * 60_000))

/* สถานะของวันนี้ (UTC เหมือนฝั่ง DB) เก็บข้ามแท็บ/รีเฟรช: v = นับ view แล้ว, f = อ่านจบแล้ว */
type Mark = 'v' | 'f'
const utcDay = () => new Date().toISOString().slice(0, 10)
const markKey = (id: string) => `view:${id}`
function readMark(id: string): Mark | null {
    try {
        const [day, m] = (localStorage.getItem(markKey(id)) ?? '').split(':')
        return day === utcDay() && (m === 'v' || m === 'f') ? m : null
    } catch { return null }
}
function writeMark(id: string, m: Mark) {
    try { localStorage.setItem(markKey(id), `${utcDay()}:${m}`) } catch { }
}

/**
 * บันทึกการเข้าชม: นับเมื่ออ่านจริงนานพอ, ส่งความคืบหน้าเท่าที่จำเป็น, อ่านจบแล้วเลิกฟัง (ไม่ render อะไร)
 * เวลาที่นับ = "เวลาที่แท็บมองเห็น และผู้ใช้ยังมี input ภายใน 30 วินาทีล่าสุด"
 */
export function ViewTracker({ articleId, readingMinutes = 1 }: { articleId: string; readingMinutes?: number }) {
    useEffect(() => {
        const mark = readMark(articleId)
        if (mark === 'f') return // วันนี้อ่านจบแล้ว ไม่มีอะไรให้บันทึกเพิ่ม

        const min = Math.max(1, readingMinutes)
        const cNeed = countNeed(min), fNeed = finishNeed(min), cap = activeCap(min)

        let active = 0                       // เวลาที่อ่านอยู่จริง (ms)
        let prev = performance.now()
        let lastInput = prev
        let maxY = window.scrollY
        let touched = false                  // กด/แตะ/พิมพ์ = มีคนอยู่จริง (เลื่อนอย่างเดียวไม่พอสำหรับเงื่อนไขนี้)
        let counted = mark === 'v'           // วันนี้ส่ง view ไปแล้ว (แท็บอื่น/รีเฟรช) → ไม่ส่งซ้ำ
        const quiet = counted                // กรณีนี้ส่งเฉพาะตอนอ่านจบ ไม่ส่งความคืบหน้า
        let finished = false
        let stopped = false
        let sends = 0
        let sent = { d: 0, s: 0 }            // ค่าที่รายงานล่าสุด

        const pct = () => {
            const max = document.documentElement.scrollHeight - window.innerHeight
            return max <= 0 ? 100 : Math.min(100, Math.round((maxY / max) * 100))
        }

        const post = (force = false) => {
            if (!force && sends >= MAX_SENDS) return
            sends++
            const d = Math.round(active), s = pct()
            sent = { d, s }
            const body = JSON.stringify({ id: articleId, d, s })
            try {
                const ok = navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'application/json' }))
                if (!ok) void fetch(ENDPOINT, { method: 'POST', body, keepalive: true })
            } catch { }
        }

        /** ส่งความคืบหน้าเฉพาะเมื่อมีอะไรเปลี่ยนจริง: สลับแท็บไปมาจึงไม่ยิงซ้ำ */
        const flush = () => {
            if (quiet || finished || !counted) return
            if (active - sent.d >= FLUSH_GAIN_MS || pct() - sent.s >= FLUSH_GAIN_PCT) post()
        }

        const act = () => { lastInput = performance.now() }
        const press = () => { touched = true; act() }
        const onScroll = () => { if (window.scrollY > maxY) maxY = window.scrollY; act() }
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') flush()
            else { prev = performance.now(); lastInput = prev } // กลับมาที่แท็บ: ไม่นับช่วงที่หายไป
        }
        const onPageHide = () => flush()

        const tick = () => {
            const now = performance.now()
            const dt = Math.min(now - prev, 2 * TICK_MS) // นาฬิกากระโดด (เครื่องหลับ/แท็บถูก throttle) ไม่นับ
            prev = now
            if (document.visibilityState !== 'visible' || now - lastInput > IDLE_MS) return
            active += dt

            if (!counted && active >= cNeed && (touched || pct() >= 5)) {
                counted = true
                writeMark(articleId, 'v')
                post()
            }
            if (counted && pct() >= 90 && active >= fNeed) {
                finished = true
                writeMark(articleId, 'f')
                post(true)
                stop()
                return
            }
            if (active >= cap) { flush(); stop() }
        }

        const timer = setInterval(tick, TICK_MS)
        const opts = { passive: true } as const
        function stop() {
            if (stopped) return
            stopped = true
            clearInterval(timer)
            window.removeEventListener('scroll', onScroll)
            window.removeEventListener('wheel', act)
            window.removeEventListener('pointermove', act)
            window.removeEventListener('pointerdown', press)
            window.removeEventListener('touchstart', press)
            window.removeEventListener('keydown', press)
            document.removeEventListener('visibilitychange', onVisibility)
            window.removeEventListener('pagehide', onPageHide)
        }

        window.addEventListener('scroll', onScroll, opts)
        window.addEventListener('wheel', act, opts)
        window.addEventListener('pointermove', act, opts)
        window.addEventListener('pointerdown', press, opts)
        window.addEventListener('touchstart', press, opts)
        window.addEventListener('keydown', press)
        document.addEventListener('visibilitychange', onVisibility)
        window.addEventListener('pagehide', onPageHide)

        return () => {
            if (!stopped) flush() // เปลี่ยนหน้าแบบ client-side navigation
            stop()
        }
    }, [articleId, readingMinutes])

    return null
}