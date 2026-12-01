'use client'
import { COLOR_TOKENS } from '@/lib/palette'
// วางที่ src/features/music/lib/use-ambient-follow.ts
// ตอนเพลงเล่น สีเรืองของพื้นหลังทั้งหน้าไหลตามความคืบหน้าของเพลง
// เรียงสีตามพาเลตต์เดียวกับแถบคลื่นของ PlayerCard (accent → rose → dusk → moss → sand → brick)
import { useEffect } from 'react'

export function useAmbientFollow(progress: () => number, active: boolean) {
    useEffect(() => {
        if (!active) return
        // คนที่ลดการเคลื่อนไหว: ไม่ให้สีพื้นหลังเปลี่ยนเอง
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        const root = document.documentElement
        const cs = getComputedStyle(root)
        const colorOf = (i: number) => `rgb(${cs.getPropertyValue(`--c-${COLOR_TOKENS[i]}`).trim()})`
        let last = -1

        const tick = () => {
            const p = Math.min(1, Math.max(0, progress() || 0))
            const k = Math.min(COLOR_TOKENS.length - 1, Math.floor(p * COLOR_TOKENS.length))
            if (k === last) return
            last = k
            root.style.setProperty('--ambient-color', colorOf(k))
            root.style.setProperty('--ambient-color-2', colorOf((k + 2) % COLOR_TOKENS.length))
        }
        tick()
        const id = window.setInterval(tick, 400) // เช็คเป็นช่วงๆ พอ ไม่ต้อง rAF
        return () => {
            clearInterval(id)
            root.style.removeProperty('--ambient-color')
            root.style.removeProperty('--ambient-color-2')
        }
    }, [progress, active])
}