/**
 * องค์ประกอบพื้นหลังที่จัดเองได้ (Plus: share.custom_bg)
 * ไฟล์นี้บริสุทธิ์: ใช้ทั้งฝั่งเซิร์ฟเวอร์ (satori) และฝั่งไคลเอนต์ (ตัวแก้ไขแบบลากวาง) โดยคืน "style object" ชุดเดียวกัน
 * จึงเห็นบนหน้าจอเหมือนรูปที่ดาวน์โหลดเป๊ะ ๆ — ใช้เฉพาะ CSS ที่ satori รองรับ (gradient, border, borderRadius, absolute)
 */
export const BG_TYPES = ['glow', 'orb', 'rings', 'dots', 'stripes', 'grid', 'frame'] as const
export type BgType = (typeof BG_TYPES)[number]
/** สีของแต่ละองค์ประกอบ: 0 = แสง 1, 1 = แสง 2, 2 = ผสมแสง 1+2, 3 = สีตัวอักษร (เส้น/จุดตัดกับพื้น) */
export type BgSlot = 0 | 1 | 2 | 3

export type BgElement = {
    t: BgType
    x: number // ตำแหน่งกึ่งกลาง แนวนอน 0–100 (% ของความกว้างการ์ด)
    y: number // ตำแหน่งกึ่งกลาง แนวตั้ง 0–100 (% ของความสูงการ์ด)
    s: number // ขนาด 5–150 (% ของด้านสั้นของการ์ด)
    c: BgSlot
    o: number // ความเข้ม 5–100
}

export const MAX_BG_ELEMENTS = 6
const CODE: Record<BgType, string> = { glow: 'g', orb: 'o', rings: 'r', dots: 'd', stripes: 's', grid: 'l', frame: 'f' }
const FROM_CODE = Object.fromEntries(Object.entries(CODE).map(([k, v]) => [v, k])) as Record<string, BgType>

const clamp = (v: number, a: number, b: number) => {
    const n = Math.round(v)
    return Number.isNaN(n) ? a : Math.max(a, Math.min(b, n)) // NaN -> ค่าต่ำสุด ไม่ให้หลุดเป็น "NaN" ใน URL
}

export function cleanElement(e: BgElement): BgElement {
    return { t: e.t, x: clamp(e.x, 0, 100), y: clamp(e.y, 0, 100), s: clamp(e.s, 5, 150), c: clamp(e.c, 0, 3) as BgSlot, o: clamp(e.o, 5, 100) }
}

/** "g.10.6.60.0.55_r.94.100.50.3.9" ↔ องค์ประกอบ (ตัวอักษรที่ปลอดภัยใน URL และผ่านตัวกรอง query ของ DB) */
export function serializeBg(list: readonly BgElement[]): string {
    return list.slice(0, MAX_BG_ELEMENTS).map((raw) => {
        const e = cleanElement(raw)
        return `${CODE[e.t]}.${e.x}.${e.y}.${e.s}.${e.c}.${e.o}`
    }).join('_')
}
export function parseBg(v: string | null | undefined): BgElement[] {
    if (!v || v.length > 200) return []
    const out: BgElement[] = []
    for (const part of v.split('_').slice(0, MAX_BG_ELEMENTS)) {
        const m = /^([a-z])\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.([0-3])\.(\d{1,3})$/.exec(part)
        const t = m && FROM_CODE[m[1]]
        if (!m || !t) continue
        out.push(cleanElement({ t, x: +m[2], y: +m[3], s: +m[4], c: +m[5] as BgSlot, o: +m[6] }))
    }
    return out
}

/** ชุดเริ่มต้น (กดเลือกแล้วแก้ต่อได้) — 'aurora' คือหน้าตาเดิมของพื้นหลังสีเอง */
export const BG_STARTS: { id: string; items: BgElement[] }[] = [
    { id: 'aurora', items: [
        { t: 'glow', x: 10, y: 6, s: 100, c: 0, o: 62 }, { t: 'glow', x: 96, y: 30, s: 84, c: 1, o: 42 },
        { t: 'glow', x: 22, y: 100, s: 96, c: 2, o: 50 }, { t: 'rings', x: 94, y: 100, s: 60, c: 3, o: 9 },
    ] },
    { id: 'orbit', items: [
        { t: 'orb', x: 80, y: 24, s: 42, c: 0, o: 60 }, { t: 'orb', x: 16, y: 80, s: 22, c: 1, o: 50 },
        { t: 'rings', x: 80, y: 24, s: 48, c: 3, o: 11 }, { t: 'glow', x: 20, y: 85, s: 70, c: 2, o: 30 },
    ] },
    { id: 'spotlight', items: [
        { t: 'glow', x: 50, y: 18, s: 100, c: 0, o: 62 }, { t: 'glow', x: 50, y: 100, s: 80, c: 1, o: 34 },
        { t: 'frame', x: 50, y: 50, s: 92, c: 3, o: 22 },
    ] },
    { id: 'dots', items: [
        { t: 'glow', x: 0, y: 0, s: 90, c: 0, o: 50 }, { t: 'dots', x: 78, y: 22, s: 56, c: 3, o: 28 },
        { t: 'dots', x: 20, y: 86, s: 40, c: 1, o: 50 }, { t: 'glow', x: 100, y: 100, s: 80, c: 1, o: 40 },
    ] },
    { id: 'stripes', items: [
        { t: 'stripes', x: 72, y: 28, s: 80, c: 0, o: 38 }, { t: 'glow', x: 8, y: 100, s: 90, c: 1, o: 46 },
        { t: 'orb', x: 86, y: 86, s: 24, c: 2, o: 55 },
    ] },
    { id: 'blueprint', items: [
        { t: 'grid', x: 50, y: 50, s: 150, c: 3, o: 13 }, { t: 'glow', x: 14, y: 8, s: 70, c: 0, o: 42 },
        { t: 'frame', x: 50, y: 50, s: 90, c: 0, o: 40 },
    ] },
]
export const BG_DEFAULT = BG_STARTS[0].items

/** แต่ละชนิดเริ่มที่ค่านี้เมื่อกด "เพิ่ม" */
export const BG_NEW: Record<BgType, BgElement> = {
    glow: { t: 'glow', x: 50, y: 40, s: 70, c: 0, o: 50 },
    orb: { t: 'orb', x: 50, y: 40, s: 30, c: 1, o: 55 },
    rings: { t: 'rings', x: 50, y: 50, s: 50, c: 3, o: 12 },
    dots: { t: 'dots', x: 50, y: 50, s: 45, c: 3, o: 30 },
    stripes: { t: 'stripes', x: 50, y: 50, s: 60, c: 0, o: 35 },
    grid: { t: 'grid', x: 50, y: 50, s: 100, c: 3, o: 14 },
    frame: { t: 'frame', x: 50, y: 50, s: 85, c: 3, o: 25 },
}

export type BgColors = { g1: string; g2: string; ink: string } // 'r,g,b'
const mixRgb = (a: string, b: string) => {
    const x = a.split(',').map(Number), y = b.split(',').map(Number)
    return x.map((v, i) => Math.round((v + y[i]) / 2)).join(',')
}
export const slotColor = (c: BgSlot, k: BgColors) => (c === 0 ? k.g1 : c === 1 ? k.g2 : c === 2 ? mixRgb(k.g1, k.g2) : k.ink)
const rgba = (v: string, a: number) => `rgba(${v},${Math.round(a * 1000) / 1000})`

export type BgNode = { key: string; style: Record<string, string | number> }
const abs = { display: 'flex', position: 'absolute' } as const

/** องค์ประกอบ → div (ซ้อนตามลำดับ: ตัวท้ายอยู่บนสุด) */
export function bgNodes(list: readonly BgElement[], W: number, H: number, colors: BgColors): BgNode[] {
    const base = Math.min(W, H)
    const out: BgNode[] = []
    list.slice(0, MAX_BG_ELEMENTS).forEach((raw, n) => {
        const e = cleanElement(raw)
        const col = slotColor(e.c, colors)
        const a = e.o / 100
        const cx = (e.x / 100) * W, cy = (e.y / 100) * H
        const size = Math.round((e.s / 100) * base)
        const box = (w: number, h: number, extra: Record<string, string | number>): BgNode['style'] =>
            ({ ...abs, left: Math.round(cx - w / 2), top: Math.round(cy - h / 2), width: Math.round(w), height: Math.round(h), ...extra })
        const k = `e${n}`
        switch (e.t) {
            case 'glow':
                {
                    // รัศมีเป็นพิกเซลคงที่ (ไม่ใช่ % ของระยะถึงมุมไกลสุด) ขนาดจึงไม่เปลี่ยนเมื่อลากไปตำแหน่งอื่น
                    const R = Math.max(8, Math.round((e.s / 100) * Math.hypot(W, H) * 0.5))
                    out.push({ key: k, style: { ...abs, left: 0, top: 0, width: W, height: H, backgroundImage: `radial-gradient(circle ${R}px at ${e.x}% ${e.y}%, ${rgba(col, a)} 0%, ${rgba(col, 0)} 100%)` } })
                }
                break
            case 'orb':
                out.push({ key: k, style: box(size, size, { borderRadius: 9999, backgroundColor: rgba(col, a) }) })
                break
            case 'rings':
                ;[0.36, 0.58, 0.82, 1.08, 1.36].forEach((m, i) => {
                    const r = Math.round(base * (e.s / 50) * m * 0.5)
                    out.push({ key: `${k}.${i}`, style: box(r * 2, r * 2, { borderRadius: 9999, border: `${i === 1 ? 2 : 1.5}px solid ${rgba(col, Math.max(0.02, a - i * a * 0.12))}` }) })
                })
                break
            case 'dots': {
                const cols = 7, step = size / (cols - 1), d = Math.max(4, Math.round(size / 26))
                for (let i = 0; i < cols; i++) for (let j = 0; j < cols; j++) {
                    out.push({ key: `${k}.${i}.${j}`, style: { ...abs, left: Math.round(cx - size / 2 + i * step - d / 2), top: Math.round(cy - size / 2 + j * step - d / 2), width: d, height: d, borderRadius: 9999, backgroundColor: rgba(col, a) } })
                }
                break
            }
            case 'stripes':
                out.push({ key: k, style: box(size, size, { borderRadius: Math.round(size * 0.08), backgroundImage: `repeating-linear-gradient(135deg, ${rgba(col, a)} 0px, ${rgba(col, a)} 3px, ${rgba(col, 0)} 3px, ${rgba(col, 0)} 24px)` }) })
                break
            case 'grid':
                out.push({ key: k, style: box(size, size, { backgroundImage: `repeating-linear-gradient(0deg, ${rgba(col, a)} 0px, ${rgba(col, a)} 1.5px, ${rgba(col, 0)} 1.5px, ${rgba(col, 0)} 54px), repeating-linear-gradient(90deg, ${rgba(col, a)} 0px, ${rgba(col, a)} 1.5px, ${rgba(col, 0)} 1.5px, ${rgba(col, 0)} 54px)` }) })
                break
            case 'frame':
                out.push({ key: k, style: box((e.s / 100) * W, (e.s / 100) * H, { borderRadius: Math.round(size * 0.04), border: `2.5px solid ${rgba(col, a)}` }) })
                break
        }
    })
    return out
}

/** กรอบโดยประมาณของชิ้นหนึ่ง (พิกเซลในพื้นที่ W×H) ไว้วาดเส้นประบอกว่าขยายแล้วไปถึงไหน */
export function bgExtent(raw: BgElement, W: number, H: number): { w: number; h: number; round: boolean } {
    const e = cleanElement(raw)
    const base = Math.min(W, H)
    const size = (e.s / 100) * base
    switch (e.t) {
        // แสงจางหายเป็นเส้นตรงถึงรัศมี R: วาดกรอบที่ครึ่งทาง (ความเข้มราว 50%) ให้เห็นว่า "แกนสว่าง" ไปถึงไหน
        case 'glow': { const d = (e.s / 100) * Math.hypot(W, H) * 0.5; return { w: d, h: d, round: true } }
        case 'orb': return { w: size, h: size, round: true }
        case 'rings': { const d = base * (e.s / 50) * 1.36; return { w: d, h: d, round: true } }
        case 'frame': return { w: (e.s / 100) * W, h: (e.s / 100) * H, round: false }
        default: return { w: size, h: size, round: false }
    }
}
