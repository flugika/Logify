'use client'
import { useCallback, useSyncExternalStore } from 'react'

// เก็บใน localStorage ของเบราว์เซอร์ ไม่ยุ่งกับ DB
const KEY = 'logify:volume'
const EVT = 'logify:volume-change'

export type VolumeState = { vol: number; muted: boolean }
const DEFAULT: VolumeState = { vol: 50, muted: false }

// snapshot ต้องคงที่ถ้าค่าไม่เปลี่ยน (ข้อกำหนดของ useSyncExternalStore)
let cache: VolumeState = DEFAULT
let raw: string | null = null
let memOnly = false // setItem ล้มเหลว (private mode / quota) → ใช้ค่าในหน่วยความจำต่อ

function read(): VolumeState {
    if (memOnly) return cache
    try {
        const r = localStorage.getItem(KEY)
        if (r === raw) return cache
        raw = r
        if (!r) return (cache = DEFAULT)
        const j = JSON.parse(r)
        const v = Math.round(Number(j.vol))
        cache = { vol: Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : DEFAULT.vol, muted: !!j.muted }
    } catch { /* localStorage ใช้ไม่ได้ → ใช้ค่าในหน่วยความจำ */ }
    return cache
}

function write(next: VolumeState) {
    cache = next
    raw = JSON.stringify(next)
    try { localStorage.setItem(KEY, raw); memOnly = false } catch { memOnly = true }
    window.dispatchEvent(new Event(EVT)) // แจ้ง component อื่นในแท็บเดียวกัน (event 'storage' ยิงเฉพาะแท็บอื่น)
}

function subscribe(cb: () => void) {
    window.addEventListener(EVT, cb)
    window.addEventListener('storage', cb)
    return () => {
        window.removeEventListener(EVT, cb)
        window.removeEventListener('storage', cb)
    }
}

export function useVolume() {
    // server snapshot = DEFAULT → ไม่เกิด hydration mismatch
    const { vol, muted } = useSyncExternalStore(subscribe, read, () => DEFAULT)

    const setVol = useCallback((v: number) => {
        const n = Math.min(100, Math.max(0, Math.round(v)))
        write({ vol: n, muted: n === 0 })
    }, [])

    const toggleMute = useCallback(() => {
        const s = read()
        // เปิดเสียงตอนระดับเป็น 0 → คืนที่ 50 กันกดแล้วไม่มีเสียง
        write(s.muted ? { vol: s.vol === 0 ? 50 : s.vol, muted: false } : { ...s, muted: true })
    }, [])

    return { vol, muted, setVol, toggleMute }
}
