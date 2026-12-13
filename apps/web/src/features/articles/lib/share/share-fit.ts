import type { ShareUnit } from './share-units'

/**
 * ประมาณ "พื้นที่ที่ข้อความกินบนการ์ด" จากโครงสร้างจริงของแต่ละบล็อก (ความสูงของเครื่องหมายคำพูด กรอบ ช่องไฟ ฯลฯ)
 * ใช้ตัวเดียวกันทั้ง client (กันเลือกเกิน) และ server (เลือกขนาดตัวอักษร/ระดับตกแต่ง)
 * จึงตรงกันเสมอ — ไม่ปล่อยให้ข้อความถูกตัดท้ายเงียบ ๆ
 * ไฟล์นี้บริสุทธิ์ ใช้ได้ทุกฝั่ง
 */
export type Tier = 'full' | 'compact' | 'tight'
export type SizeKind = 'square' | 'p45' | 'p34' | 'story' | 'l43' | 'og'
export type LayoutKind = 'quote' | 'record' | 'paper' | 'chat' | 'polaroid'

export const SIZE: Record<SizeKind, [number, number]> = {
    square: [1080, 1080], p45: [1080, 1350], p34: [1080, 1440], story: [1080, 1920], l43: [1440, 1080], og: [1200, 630], // og = รูปพรีวิวลิงก์ (LINE/Facebook/X) ไม่ได้อยู่ในตัวเลือกดาวน์โหลด
}

export type Area = { x: number; y: number; w: number; h: number }

/**
 * พื้นที่ของแต่ละ layout (หน่วย px ของการ์ดขนาดเต็ม)
 * - area  = กล่องที่ข้อความถูกจัดวางอยู่ (ตำแหน่งจริงบนการ์ด)
 * - textW/textH = ขนาดที่ข้อความใช้ได้จริง (หลังหักขอบกระดาษ/กรอบโพลารอยด์/หัวแชต)
 * - paper:    กระดาษวางบนพื้น ข้อความอยู่ในแผ่นกระดาษ (sheet = area)
 * - chat:     หัวแชต (ชื่อผู้เขียน) + ฟองข้อความ (head = ความสูงหัวแชต)
 * - polaroid: ภาพถ่ายด้านบน (photoH) + แถบคำบรรยายด้านล่าง (cap) ข้อความอยู่ในแถบนี้
 */
export function geometry(kind: SizeKind, layout: LayoutKind) {
    const [W, H] = SIZE[kind]
    const base = Math.min(W, H)
    const record = layout === 'record'
    const wide = W > H
    const pad = Math.round(base * 0.085)
    const artSize = record ? Math.round(wide ? H * 0.46 : W * 0.36) : 0
    const footer = kind === 'og' ? 110 : 175
    const area: Area = { x: pad, y: pad, w: W - pad * 2, h: H - pad * 2 - footer }
    let textW = record && wide ? W - pad * 2 - artSize * 1.3 - pad * 0.7 : area.w
    let textH = record && !wide ? area.h - artSize - pad * 0.7 : area.h
    let inner = 0, head = 0, frame = 0, photoH = 0, card: Area = area, cap: Area = area
    if (layout === 'paper') {
        inner = Math.round(base * 0.065)
        textW = area.w - inner * 2
        textH = area.h - inner * 2
    } else if (layout === 'chat') {
        head = Math.round(base * 0.12)
        textW = area.w
        textH = area.h - Math.round(head * 1.2)
    } else if (layout === 'polaroid') {
        const ch = area.h - Math.round(base * 0.035) // เผื่อมุมที่เอียงไม่ล้ำไปทับบรรทัดชื่อเรื่องด้านล่าง
        const cw = Math.min(area.w, Math.round(ch * 0.86))
        card = { x: area.x + Math.round((area.w - cw) / 2), y: area.y, w: cw, h: ch }
        frame = Math.round(cw * 0.06)
        photoH = Math.min(cw - frame * 2, Math.round(ch * 0.52))
        const capH = ch - frame - photoH - Math.round(frame * 0.4)
        cap = { x: card.x + frame, y: card.y + frame + photoH, w: cw - frame * 2, h: capH }
        const m = Math.round(frame * 0.55)
        textW = cap.w - m * 2
        textH = cap.h - m * 2
    }
    return { W, H, base, pad, record, wide, artSize, textW, textH, footer, area, inner, head, frame, photoH, card, cap }
}

/** layout ที่ข้อความบนการ์ดเป็นตัวอักษรเข้มบนพื้นกระดาษสีอ่อนเสมอ (ไม่ขึ้นกับธีมมืด/สว่าง) */
export const isPaperLike = (l: LayoutKind) => l === 'paper' || l === 'polaroid'

/** ช่องว่างตรง "…" ระหว่างช่วงที่ไม่ต่อเนื่อง (เท่าของขนาดตัวอักษร) */
export const GAP_EM = 1.5

/**
 * layout แชต: ทุกบล็อกกลายเป็นฟองข้อความ สลับซ้าย/ขวา — ใช้ฟังก์ชันเดียวกันทั้งตอนประมาณพื้นที่และตอนวาด
 */
export function layoutUnits(units: readonly ShareUnit[], layout: LayoutKind): ShareUnit[] {
    if (layout !== 'chat') return [...units]
    return units.map((u, k) => ({ ...u, kind: 'chat' as const, side: k % 2 === 0 ? 'in' as const : 'out' as const, align: undefined, dropcap: undefined, level: undefined }))
}

const CHAR = 0.54 // ความกว้างเฉลี่ยต่อตัวอักษร (เทียบ font-size) ไทย/ละติน
const SLACK = 1.08 // เผื่อการตัดคำ

const wrap = (ln: number[], size: number, width: number) => {
    const per = Math.max(1, Math.floor(width / (size * CHAR) / SLACK))
    let lines = 0
    for (const g of ln) lines += Math.max(1, Math.ceil(g / per))
    return lines
}

export const showQuoteMark = (units: readonly ShareUnit[], tier: Tier, layout: LayoutKind) =>
    layout === 'quote' && tier === 'full' && units[0]?.kind === 'paragraph'

function blockHeight(u: ShareUnit, fs: number, w: number, tier: Tier): number {
    const rem = (x: number) => (x * 16 * fs) / 18
    const k = tier === 'full' ? 1 : tier === 'compact' ? 0.7 : 0.5
    const text = (size: number, width: number, lh: number) => wrap(u.ln, size, width) * size * lh
    switch (u.kind) {
        case 'heading':
            return u.level === 3 ? text(fs * 1.16, w, 1.5) : text(fs * 1.64, w, 1.4) + rem(0.6) + 3
        case 'dialogue':
            return 2 * rem(3 * k + 0.4) + rem(1) + text(fs, w - rem(2), 1.9) + rem(1.2)
        case 'pullQuote':
            return text(fs * 1.38, w - 4 - rem(1.5 * Math.max(k, 0.7)), 1.7) + rem(0.5) + rem(1.2)
        case 'letter': {
            const size = fs * 0.93
            const lines = wrap(u.ln, size, w - rem(k >= 0.7 ? 3.4 : 1.6) - rem(1.5))
            return lines * rem(2) + rem(2) + rem(1.5)
        }
        case 'verse': {
            const lh = rem(2.2)
            const lines = wrap(u.ln, fs * 0.944, w - rem(3.4))
            return Math.max(lines * lh, 2 * lh + rem(0.5)) + rem(0.7) + rem(1.2)
        }
        case 'chat':
            return text(fs * 0.889, w * 0.78 - rem(2), 1.7) + rem(1)
        default:
            return text(fs, w, 1.75) + (tier === 'full' && u.dropcap && u.n >= 30 ? fs * 0.6 : 0)
    }
}

export function totalHeight(units: readonly ShareUnit[], fs: number, tier: Tier, kind: SizeKind, layout: LayoutKind, gaps = 0) {
    const g = geometry(kind, layout)
    const gap = fs * (tier === 'tight' ? 0.4 : 0.6)
    const us = layoutUnits(units, layout)
    let h = (us.length - 1) * gap + gaps * fs * GAP_EM
    for (const u of us) h += blockHeight(u, fs, g.textW, tier)
    if (showQuoteMark(us, tier, layout)) h += fs * 2.2 * 0.9
    return h
}

const TIERS: [Tier, number][] = [['full', 0.04], ['compact', 0.034], ['tight', 0.03]]
const USABLE = 0.94 // ใช้ได้ไม่เกิน 94% ของพื้นที่ข้อความ (เผื่อความคลาดเคลื่อนของการประมาณ)

/** ขั้นปรับขนาดตัวอักษร (ผู้ใช้เลือก -2..+2) เทียบกับขนาดอัตโนมัติ */
export const SIZE_STEPS = [0.8, 0.9, 1, 1.12, 1.25] as const

/**
 * เลือกระดับตกแต่ง + ขนาดตัวอักษรที่ใหญ่ที่สุดที่ยังพอดี แล้วปรับตามขั้น `step` ของผู้ใช้
 * • ขั้นที่ทำให้ล้นการ์ดถูกลดลงอัตโนมัติ (maxStep = ขั้นใหญ่สุดที่ยังพอดี) ทั้ง client และ server ใช้ฟังก์ชันนี้เหมือนกัน
 * • ไม่พอดีที่เล็กสุด = null
 */
export function planFit(units: readonly ShareUnit[], kind: SizeKind, layout: LayoutKind, step = 0, gaps = 0): { fs: number; tier: Tier; maxStep: number; step: number } | null {
    if (!units.length) return null
    const g = geometry(kind, layout)
    const avail = g.textH * USABLE
    const max = g.base * (g.record ? 0.046 : layout === 'chat' ? 0.05 : layout === 'polaroid' ? 0.046 : 0.052)
    for (const [tier, floor] of TIERS) {
        const lo = g.base * floor
        if (totalHeight(units, lo, tier, kind, layout, gaps) > avail) continue
        let a = lo, b = Math.max(lo, max)
        for (let i = 0; i < 14; i++) {
            const m = (a + b) / 2
            if (totalHeight(units, m, tier, kind, layout, gaps) <= avail) a = m
            else b = m
        }
        const auto = Math.floor(a) // ห้ามปัดขึ้นข้ามขอบการตัดบรรทัด (F-29)
        let maxStep = 0
        for (let k = 1; k <= 2; k++) {
            if (totalHeight(units, Math.round(auto * SIZE_STEPS[2 + k]), tier, kind, layout, gaps) <= avail) maxStep = k
            else break
        }
        const eff = Math.max(-2, Math.min(maxStep, Math.round(step)))
        return { fs: Math.round(auto * SIZE_STEPS[2 + eff]), tier, maxStep, step: eff }
    }
    return null
}

/** สัดส่วนพื้นที่ที่ใช้เมื่อเล็กสุด/เรียบสุด: ≤ 1 = เลือกได้, > 1 = ล้นการ์ด */
export function fillOf(units: readonly ShareUnit[], kind: SizeKind, layout: LayoutKind, gaps = 0): number {
    if (!units.length) return 0
    const g = geometry(kind, layout)
    return totalHeight(units, g.base * 0.03, 'tight', kind, layout, gaps) / (g.textH * USABLE)
}
