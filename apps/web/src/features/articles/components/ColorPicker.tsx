'use client'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Tooltip } from '@/components/ui/Tooltip'
import type { SharePlusT } from '@/lib/i18n/articles/share-plus'

/**
 * ตัวเลือกสี (HSV) ไม่พึ่ง library: กรอบ ความอิ่ม×ความสว่าง + แถบเฉดสี + ช่อง hex + หยดสีจากหน้าจอ (ถ้าเบราว์เซอร์รองรับ) + สีแนะนำ
 * ค่าเข้า/ออกเป็น hex 6 หลักตัวพิมพ์ใหญ่ไม่มี '#' (เหมือน ShareStyle.bc/g1/g2)
 */
type Hsv = { h: number; s: number; v: number }

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

export function hexToHsv(hex: string): Hsv {
    const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
    let h = 0
    if (d) {
        if (max === r) h = ((g - b) / d) % 6
        else if (max === g) h = (b - r) / d + 2
        else h = (r - g) / d + 4
        h = Math.round(h * 60)
        if (h < 0) h += 360
    }
    return { h, s: max ? d / max : 0, v: max }
}

export function hsvToHex({ h, s, v }: Hsv): string {
    const f = (n: number) => {
        const k = (n + h / 60) % 6
        return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
    }
    return [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
}

/** "#abc" / "aabbcc" / "#AABBCC" → "AABBCC" (ไม่ถูกต้อง = null) */
export function normHex(raw: string): string | null {
    const v = raw.trim().replace(/^#/, '')
    if (/^[0-9a-fA-F]{3}$/.test(v)) return v.split('').map((c) => c + c).join('').toUpperCase()
    return /^[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null
}

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--text))] focus-visible:ring-offset-2 focus-visible:ring-offset-[rgb(var(--bg))]'
const thumbCss =
    '[&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_rgba(0,0,0,.35),0_2px_6px_rgba(0,0,0,.4)] ' +
    '[&::-moz-range-thumb]:h-[14px] [&::-moz-range-thumb]:w-[14px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-[0_0_0_1px_rgba(0,0,0,.35),0_2px_6px_rgba(0,0,0,.4)]'

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }

export function ColorPicker({ value, onChange, swatches = [], p }: {
    value: string; onChange: (hex: string) => void; swatches?: string[]; p: SharePlusT
}) {
    const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value))
    const emitted = useRef(value)
    const area = useRef<HTMLDivElement>(null)
    const drag = useRef<number | null>(null)
    const [draft, setDraft] = useState<string | null>(null)
    const [hex, setHex] = useState(value) // hex ที่แสดง: เก็บไว้เอง ไม่คำนวณกลับจาก HSV (กันค่าที่พิมพ์เพี้ยนจากการปัดเศษ)
    const eye = typeof window !== 'undefined' ? (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper : undefined

    // ค่าจากภายนอกเปลี่ยน (เช่น กดพาเลตต์) → ซิงก์ แต่ถ้าเป็นค่าที่เราส่งออกเองให้คงเฉดสีไว้ (ไม่งั้นสีเทา/ดำจะทำให้ hue กระโดดเป็น 0)
    useEffect(() => {
        if (value !== emitted.current) { emitted.current = value; setHsv(hexToHsv(value)); setHex(value); setDraft(null) }
    }, [value])

    const commit = (next: Hsv) => {
        setHsv(next)
        const hx = hsvToHex(next)
        setHex(hx)
        if (hx !== emitted.current) { emitted.current = hx; onChange(hx) }
    }
    const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
        const r = area.current?.getBoundingClientRect()
        if (!r || !r.width || !r.height) return
        commit({ ...hsv, s: clamp((e.clientX - r.left) / r.width, 0, 1), v: 1 - clamp((e.clientY - r.top) / r.height, 0, 1) })
    }
    const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
        const d = e.shiftKey ? 0.1 : 0.02
        const m: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }
        const v = m[e.key]
        if (!v) return
        e.preventDefault()
        commit({ ...hsv, s: clamp(hsv.s + v[0], 0, 1), v: clamp(hsv.v + v[1], 0, 1) })
    }
    const applyHex = (raw: string) => {
        const hx = normHex(raw)
        if (hx) { emitted.current = hx; setHsv(hexToHsv(hx)); setHex(hx); onChange(hx); setDraft(null) }
    }
    const bad = draft !== null && !normHex(draft)
    const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 })

    return (
        <div className="space-y-3">
            {/* กรอบ ความอิ่ม (ซ้าย→ขวา) × ความสว่าง (ล่าง→บน) */}
            <div
                ref={area} role="slider" tabIndex={0} aria-label={p.pickerArea}
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hsv.s * 100)}
                aria-valuetext={p.pickerAreaValue(Math.round(hsv.s * 100), Math.round(hsv.v * 100))}
                onKeyDown={onKey}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = e.pointerId; fromPointer(e) }}
                onPointerMove={(e) => { if (drag.current === e.pointerId && e.buttons) fromPointer(e) }}
                onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} onLostPointerCapture={() => { drag.current = null }}
                className={`relative h-36 w-full cursor-crosshair touch-none select-none rounded-[8px] shadow-[0_0_0_1px_rgb(var(--text)/.2)] ${ring}`}
                style={{ background: `linear-gradient(to top,#000,rgba(0,0,0,0)),linear-gradient(to right,#fff,#${pure})` }}
            >
                <span aria-hidden className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_0_1px_rgba(0,0,0,.35),0_2px_6px_rgba(0,0,0,.4)]"
                    style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: `#${hex}` }} />
            </div>

            {/* เฉดสี */}
            <input type="range" min={0} max={360} value={hsv.h} aria-label={p.pickerHue} aria-valuetext={`${hsv.h}°`}
                onChange={(e) => commit({ ...hsv, h: Number(e.target.value) })}
                className={`block h-3 w-full cursor-pointer touch-manipulation appearance-none rounded-full bg-transparent ${thumbCss} ${ring}`}
                style={{ background: 'linear-gradient(to right,#f00,#ff0 17%,#0f0 33%,#0ff 50%,#00f 67%,#f0f 83%,#f00)' }} />

            {/* hex + หยดสี */}
            <div className="flex items-center gap-2">
                <i aria-hidden className="block h-8 w-8 shrink-0 rounded-[8px] shadow-[0_0_0_1px_rgb(var(--text)/.25)]" style={{ background: `#${hex}` }} />
                <label className="relative min-w-0 flex-1">
                    <span className="sr-only">{p.pickerHex}</span>
                    <span aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-text/55">#</span>
                    <input
                        value={draft ?? hex} maxLength={7} spellCheck={false} autoComplete="off" inputMode="text" aria-invalid={bad || undefined}
                        onChange={(e) => { const v = e.target.value; if (/^#?[0-9a-fA-F]{6}$/.test(v)) applyHex(v); else setDraft(v) }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (normHex(draft ?? hex)) applyHex(draft ?? hex); else setDraft(null) } }}
                        onBlur={() => { if (draft !== null && normHex(draft)) applyHex(draft); else setDraft(null) }}
                        className={`h-8 w-full rounded-[8px] border bg-transparent pl-6 pr-2 font-mono text-sm uppercase tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--text))] ${bad ? 'border-[rgb(var(--danger-text))]' : 'border-text/25'}`}
                    />
                </label>
                {eye && (
                    <Tooltip content={p.pickerEye} describe={false} portal>
                        <button type="button" aria-label={p.pickerEye}
                            onClick={() => { new eye().open().then((r) => applyHex(r.sRGBHex)).catch(() => { }) }}
                            className={`grid h-8 w-8 touch-manipulation place-items-center rounded-[8px] bg-text/[0.09] transition-colors hover:bg-text/[0.18] ${ring}`}>
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                <path d="m2 22 1-1h3l9-9M3 21v-3l9-9" /><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3z" />
                            </svg>
                        </button>
                    </Tooltip>
                )}
            </div>

            {swatches.length > 0 && (
                <div role="group" aria-label={p.pickerSwatches} className="flex flex-wrap gap-1.5">
                    {swatches.map((c) => (
                        <button key={c} type="button" aria-label={`#${c}`} aria-pressed={c === hex} onClick={() => applyHex(c)}
                            className={`h-6 w-6 touch-manipulation rounded-full transition-shadow ${ring} ${c === hex ? 'shadow-[0_0_0_2px_rgb(var(--bg)),0_0_0_4px_rgb(var(--text))]' : 'shadow-[0_0_0_1px_rgb(var(--text)/.25)] hover:shadow-[0_0_0_1px_rgb(var(--text)/.6)]'}`}
                            style={{ background: `#${c}` }} />
                    ))}
                </div>
            )}
        </div>
    )
}
