'use client'
import { useEffect, useRef } from 'react'

/**
 * Ambient bleed v2
 * - การ์ดมีรูป (data-cover): ดึง palette จากรูป (2 สี) แล้วให้พื้นหลังไหลตามสีของรูปนั้น
 * - การ์ดไม่มีรูป: ใช้สี --tint (mood/หมวด)
 * - เมาส์: hover | คีย์บอร์ด: focus | มือถือ: การ์ดที่ผ่านกลางจอ
 * ถ้าอ่านพิกเซลไม่ได้ (CORS) จะ fallback เป็น --tint เอง
 * ข้อแนะนำระยะยาว: คำนวณ palette ตอนอัปโหลดแล้วเก็บในคอลัมน์ cover_palette จะเร็วและไม่ต้องพึ่ง CORS
 */

type Pair = [string, string]
const cache = new Map<string, Pair | null>()
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

function toHsv(r: number, g: number, b: number): [number, number, number] {
    r /= 255; g /= 255; b /= 255
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
    let h = 0
    if (d) {
        if (max === r) h = ((g - b) / d) % 6
        else if (max === g) h = (b - r) / d + 2
        else h = (r - g) / d + 4
        h *= 60
        if (h < 0) h += 360
    }
    return [h, max ? d / max : 0, max]
}

function fromHsv(h: number, s: number, v: number): string {
    const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c
    let r = 0, g = 0, b = 0
    if (h < 60) [r, g, b] = [c, x, 0]
    else if (h < 120) [r, g, b] = [x, c, 0]
    else if (h < 180) [r, g, b] = [0, c, x]
    else if (h < 240) [r, g, b] = [0, x, c]
    else if (h < 300) [r, g, b] = [x, 0, c]
    else[r, g, b] = [c, 0, x]
    return `rgb(${Math.round((r + m) * 255)} ${Math.round((g + m) * 255)} ${Math.round((b + m) * 255)})`
}

function extract(src: string): Promise<Pair | null> {
    if (cache.has(src)) return Promise.resolve(cache.get(src)!)
    return new Promise((resolve) => {
        const done = (v: Pair | null) => { cache.set(src, v); resolve(v) }
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onerror = () => {
            if (process.env.NODE_ENV === 'development') console.warn('[ambient] failed to load cover image, falling back to mood tint:', src)
            done(null)
        }
        img.onload = () => {
            try {
                const S = 32
                const cv = document.createElement('canvas')
                cv.width = cv.height = S
                const ctx = cv.getContext('2d', { willReadFrequently: true })!
                ctx.drawImage(img, 0, 0, S, S)
                const px = ctx.getImageData(0, 0, S, S).data
                const B = 12
                const bk = Array.from({ length: B }, () => ({ w: 0, h: 0, s: 0, v: 0 }))
                let total = 0
                for (let i = 0; i < px.length; i += 4) {
                    if (px[i + 3] < 200) continue
                    const [h, s, v] = toHsv(px[i], px[i + 1], px[i + 2])
                    if (s < 0.18 || v < 0.18) continue
                    const w = s * s * v // เน้นสีสด
                    const k = Math.floor((h / 360) * B) % B
                    bk[k].w += w; bk[k].h += w * h; bk[k].s += w * s; bk[k].v += w * v
                    total += w
                }
                if (total < 1) return done(null) // รูปขาวดำ/ซีด → ให้ใช้สี mood แทน
                const ranked = bk.map((b, i) => ({ ...b, i })).filter((b) => b.w > 0).sort((a, b) => b.w - a.w)
                const mk = (b: (typeof ranked)[number]) =>
                    fromHsv(b.h / b.w, clamp((b.s / b.w) * 1.15, 0.5, 0.95), clamp(b.v / b.w, 0.6, 0.9))
                const first = ranked[0]
                const second = ranked.find((b) => {
                    const d = Math.abs(b.i - first.i)
                    return Math.min(d, B - d) >= 2 && b.w > total * 0.05
                })
                done([mk(first), second ? mk(second) : mk(first)])
            } catch {
                if (process.env.NODE_ENV === 'development') console.warn('[ambient] cannot read cover pixels (CORS?), falling back to mood tint:', src)
                done(null) // canvas ถูก taint (CORS)
            }
        }
        img.src = src
    })
}

export function AmbientFeed({ children }: { children: React.ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        const root = document.documentElement
        let req = 0

        const clear = () => {
            req++
            root.style.removeProperty('--ambient-color')
            root.style.removeProperty('--ambient-color-2')
        }
        const set = (a: string, b = a) => {
            root.style.setProperty('--ambient-color', a)
            root.style.setProperty('--ambient-color-2', b)
        }
        const apply = (card: HTMLElement | null | undefined) => {
            if (!card) return clear()
            const mine = ++req
            const fallback = () => {
                const tint = getComputedStyle(card).getPropertyValue('--tint').trim()
                if (tint) set(`rgb(${tint})`)
            }
            const cover = card.dataset.cover
            if (!cover) return fallback()
            extract(cover).then((p) => {
                if (mine !== req) return // ผู้ใช้ย้ายไปการ์ดอื่นแล้ว
                if (p) set(p[0], p[1])
                else fallback()
            })
        }
        const cardOf = (t: EventTarget | null) => (t as HTMLElement | null)?.closest?.<HTMLElement>('[data-ambient]')

        const onOver = (e: PointerEvent) => { if (e.pointerType === 'mouse') apply(cardOf(e.target)) }
        const onFocus = (e: FocusEvent) => apply(cardOf(e.target))

        el.addEventListener('pointerover', onOver)
        el.addEventListener('pointerleave', clear)
        el.addEventListener('focusin', onFocus)
        el.addEventListener('focusout', clear)

        // มือถือ/จอสัมผัส: ไม่มี hover → ใช้การ์ดที่ผ่านเส้นกลางจอ
        let io: IntersectionObserver | undefined
        if (window.matchMedia('(hover: none)').matches) {
            io = new IntersectionObserver(
                (entries) => entries.forEach((e) => e.isIntersecting && apply(e.target as HTMLElement)),
                { rootMargin: '-45% 0px -45% 0px' },
            )
            el.querySelectorAll('[data-ambient]').forEach((c) => io!.observe(c))
        }

        return () => {
            el.removeEventListener('pointerover', onOver)
            el.removeEventListener('pointerleave', clear)
            el.removeEventListener('focusin', onFocus)
            el.removeEventListener('focusout', clear)
            io?.disconnect()
            clear()
        }
    }, [])

    return <div ref={ref}>{children}</div>
}