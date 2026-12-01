import { subUnit, type ShareUnit } from './share-units'
import { fillOf } from './share-fit'
import { cleanElement, parseBg, serializeBg, type BgElement } from './share-bg'

/**
 * ตัวเลือกการ์ดบทความ + กติกาการเลือกท่อน (ใช้ร่วมกัน client / route / renderer)
 * กติกาเลือก: ปกติต่อเนื่องเท่านั้น (กันคนเอาประโยคที่ไม่ต่อกันมาแล้วเข้าใจผิด)
 * Plus: เลือกได้หลายช่วงที่ไม่ติดกัน (สูงสุด MAX_SEGS ช่วง) การ์ดจะคั่นด้วย "…" ให้ผู้อ่านรู้ว่ามีส่วนที่ข้าม
 */
export const SHARE_KINDS = ['square', 'p45', 'p34', 'story', 'l43', 'og'] as const
export type ShareKindSize = (typeof SHARE_KINDS)[number]

export const SHARE_LAYOUTS = ['quote', 'record', 'paper', 'chat', 'polaroid'] as const
export type ShareLayout = (typeof SHARE_LAYOUTS)[number]
/** layout ที่เป็นฟีเจอร์ Plus (share.layouts) */
export const PLUS_LAYOUTS: readonly ShareLayout[] = ['paper', 'chat', 'polaroid']

export type ShareStyle = {
    kind: ShareKindSize
    layout: ShareLayout
    theme: 'dark' | 'light'
    bg: 'mood' | 'cover' | 'plain' | 'custom'
    bc: string // สีพื้นหลังที่เลือกเอง (hex 6 หลักไม่มี #) ใช้เมื่อ bg = custom — ฟีเจอร์ Plus
    bp: string // id พาเลตต์สำเร็จรูป ('' = สีที่ใส่เอง)
    g1: string // สีแสง 1 ที่ใส่เอง (hex 6 หลัก; '' = ใช้ของพาเลตต์/คำนวณให้)
    g2: string // สีแสง 2
    bx: BgElement[] // องค์ประกอบพื้นหลังที่จัดเอง ([] = ชุดเริ่มต้น aurora)
    font: 'serif' | 'sans'
    align: 'left' | 'center'
    title: boolean
    author: boolean
    music: boolean
    logo: boolean
    z: number // ขั้นขนาดตัวอักษร -2..+2 (0 = อัตโนมัติ)
}

/** ps/pe = ประโยคที่เลือกในบล็อกเดียว (ใช้ได้เมื่อ s = e และไม่มี more); more = ช่วงเพิ่มเติมที่ไม่ติดกัน (Plus) */
export type ShareOptions = ShareStyle & { s: number; e: number; more?: Seg[]; h?: string; ps?: number; pe?: number }
export type Seg = [number, number]
export const MAX_SEGS = 4

export const DEFAULT_STYLE: ShareStyle = {
    kind: 'square', layout: 'quote', theme: 'dark', bg: 'mood', bc: 'F3E6D3', bp: 'sand', g1: '', g2: '', bx: [], font: 'serif', align: 'left',
    title: true, author: true, music: true, logo: true, z: 0,
}

/** r = สัดส่วน กว้าง/สูง สำหรับกรอบพรีวิว */
export const KIND_META: readonly { k: ShareKindSize; r: number; px: string }[] = [
    { k: 'square', r: 1, px: '1080×1080' },
    { k: 'p45', r: 4 / 5, px: '1080×1350' },
    { k: 'p34', r: 3 / 4, px: '1080×1440' },
    { k: 'story', r: 9 / 16, px: '1080×1920' },
    { k: 'l43', r: 4 / 3, px: '1440×1080' },
]

export const MAX_ROWS = 12

/* ---------- พาเลตต์พื้นหลัง (Plus: share.custom_bg) ---------- */
// ชื่อที่แสดงอยู่ใน i18n (lib/i18n/article/share.ts → paletteNames) ไม่ฝังที่นี่
// bg = สีพื้น, g1/g2 = สีแสงฟุ้งที่จับคู่กับพื้นแล้ว (คู่สีที่คัดมาให้ดูดีและตัวอักษรอ่านง่าย)
export const SHARE_PALETTES = [
    { id: 'midnight', bg: '14182B', g1: '5B6CFF', g2: 'C77DFF' },
    { id: 'ember', bg: '1F1410', g1: 'E4572E', g2: 'F3A712' },
    { id: 'forest', bg: '0F2A22', g1: '3DA77A', g2: 'D9C77A' },
    { id: 'ocean', bg: '0B2B3A', g1: '2EC4B6', g2: '4D7CFE' },
    { id: 'plum', bg: '2A1633', g1: 'D45FA8', g2: 'F2A365' },
    { id: 'sand', bg: 'F3E6D3', g1: 'D98B4A', g2: '6FA3A0' },
    { id: 'rose', bg: 'F7E7E4', g1: 'E58EA0', g2: 'F2B880' },
    { id: 'mist', bg: 'E8EEF2', g1: '7FA6D6', g2: 'B9A3DE' },
] as const

const HEX6 = /^[0-9a-fA-F]{6}$/
const toRgb = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const luminance = (hex: string) => {
    const [r, g, b] = toRgb(hex).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/**
 * พื้นที่สว่างกว่าค่านี้ → ใช้ตัวอักษรเข้ม, ไม่เกิน → ตัวอักษรสว่าง
 * ≈0.179 คือจุดที่ contrast ของตัวอักษรขาวกับดำเท่ากัน (เดิม 0.4 ทำให้พื้นโทนกลางได้ตัวขาว contrast ราว 3:1 ต่ำกว่า WCAG 4.5:1)
 * ปัดเป็น 0.18 — ถ้าสีหมึกจริงของ renderer ไม่ใช่ขาว/ดำล้วน ให้ปรับค่านี้ค่าเดียวหลังดูภาพจริง
 */
export const LIGHT_BG_LUMINANCE = 0.18
function rotateHue(hex: string, deg: number): string {
    const [r, g, b] = toRgb(hex).map((v) => v / 255)
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
    let h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
    h = ((h * 60 + deg) % 360 + 360) % 360
    const l = (mx + mn) / 2
    const sat = Math.max(0.45, d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)))
    const L = l < 0.5 ? Math.min(0.62, l + 0.3) : Math.max(0.55, l - 0.1) // ดึงให้เห็นเป็นแสง ไม่กลืนพื้น
    const c = (1 - Math.abs(2 * L - 1)) * sat, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = L - c / 2
    const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
    return [r1, g1, b1].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
}
/** สีที่ผู้ใช้ใส่เอง (ไม่มีพาเลตต์) → สร้างแสงคู่สีจากสีพื้นให้เอง */
export function customPalette(bc: string, bp: string, c1 = '', c2 = '') {
    // สีพื้นผิดรูปแบบ → ใช้ค่าเริ่มต้น (เดิมจะได้ NaN ในสตริง rgb)
    const base = HEX6.test(bc) ? bc.toUpperCase() : DEFAULT_STYLE.bc
    const preset = SHARE_PALETTES.find((p) => p.id === bp && p.bg === base)
    const g1 = HEX6.test(c1) ? c1.toUpperCase() : preset?.g1 ?? rotateHue(base, 28)
    const g2 = HEX6.test(c2) ? c2.toUpperCase() : preset?.g2 ?? rotateHue(base, -42)
    const rgb = (h: string) => toRgb(h).join(',')
    return { bg: rgb(base), g1: rgb(g1), g2: rgb(g2), light: luminance(base) > LIGHT_BG_LUMINANCE }
}

const pick = <T extends string>(v: string | null, list: readonly T[], d: T): T =>
    v && (list as readonly string[]).includes(v) ? (v as T) : d
const flag = (v: string | null, d: boolean) => (v === '1' ? true : v === '0' ? false : d)

/** "3-5,9-9" → ช่วงเรียงลำดับ รวมช่วงที่ซ้อน/ติดกันแล้ว (สูงสุด MAX_SEGS ช่วง, รวมไม่เกิน MAX_ROWS แถว) */
export function normSegs(list: readonly Seg[]): Seg[] {
    const sorted = list.map(([a, b]) => (a <= b ? [a, b] : [b, a]) as Seg).sort((x, y) => x[0] - y[0])
    const out: Seg[] = []
    for (const sg of sorted) {
        const last = out[out.length - 1]
        if (last && sg[0] <= last[1] + 1) last[1] = Math.max(last[1], sg[1])
        else out.push([sg[0], sg[1]])
    }
    return out.slice(0, MAX_SEGS)
}
export const segCount = (segs: readonly Seg[]) => segs.reduce((n, [a, b]) => n + b - a + 1, 0)
/** ตัดแถวส่วนเกินให้ไม่เกิน MAX_ROWS (ตัดจากท้ายสุด) */
function capRows(segs: Seg[]): Seg[] {
    let left = MAX_ROWS
    const out: Seg[] = []
    for (const [a, b] of segs) {
        if (left <= 0) break
        const e = Math.min(b, a + left - 1)
        out.push([a, e]); left -= e - a + 1
    }
    return out
}

export function parseOptions(sp: URLSearchParams): ShareOptions {
    const D = DEFAULT_STYLE
    const raw = (sp.get('r') ?? '').split(',').slice(0, MAX_SEGS * 2)
    const parsed: Seg[] = []
    for (const part of raw) {
        const m = /^(\d{1,4})-(\d{1,4})$/.exec(part)
        if (m) parsed.push([Number(m[1]), Number(m[2])])
    }
    const segs = capRows(normSegs(parsed.length ? parsed : [[0, 0]]))
    const [s, e] = segs[0]
    const more = segs.slice(1)
    const h = sp.get('h')
    const pm = /^(\d{1,3})-(\d{1,3})$/.exec(sp.get('p') ?? '')
    const single = !more.length && s === e
    const ps = pm && single ? Math.min(Number(pm[1]), Number(pm[2])) : undefined
    const pe = pm && single ? Math.max(Number(pm[1]), Number(pm[2])) : undefined
    const zq = Number(sp.get('z') ?? 0)
    const hex = (k: string) => (HEX6.test(sp.get(k) ?? '') ? sp.get(k)!.toUpperCase() : '')
    const bc = hex('bc')
    return {
        kind: pick(sp.get('kind'), SHARE_KINDS, D.kind),
        layout: pick(sp.get('layout'), SHARE_LAYOUTS, D.layout),
        theme: pick(sp.get('theme'), ['dark', 'light'] as const, D.theme),
        bg: pick(sp.get('bg'), ['mood', 'cover', 'plain', 'custom'] as const, D.bg),
        bc: bc || D.bc,
        // ไม่ได้ระบุสีเอง (bc) → ใช้คู่ bc/bp ค่าเริ่มต้นให้สอดคล้องกัน (round-trip ของค่าเริ่มต้นจึงเท่าเดิม)
        bp: /^[a-z]{2,12}$/.test(sp.get('bp') ?? '') ? sp.get('bp')! : (bc ? '' : D.bp),
        g1: hex('c1'), g2: hex('c2'),
        bx: parseBg(sp.get('bx')),
        font: pick(sp.get('font'), ['serif', 'sans'] as const, D.font),
        align: pick(sp.get('align'), ['left', 'center'] as const, D.align),
        title: flag(sp.get('t'), D.title),
        author: flag(sp.get('a'), D.author),
        music: flag(sp.get('m'), D.music),
        logo: flag(sp.get('l'), D.logo),
        z: Number.isFinite(zq) ? Math.max(-2, Math.min(2, Math.round(zq))) : 0,
        s, e, more: more.length ? more : undefined, ps, pe,
        h: h && /^[a-z0-9]{1,10}$/.test(h) ? h : undefined,
    }
}

export function toQuery(o: ShareOptions): string {
    const p = new URLSearchParams({
        kind: o.kind, layout: o.layout, theme: o.theme, bg: o.bg, font: o.font, align: o.align,
        t: o.title ? '1' : '0', a: o.author ? '1' : '0', m: o.music ? '1' : '0', l: o.logo ? '1' : '0',
        r: segsOf(o).map(([a, b]) => `${a}-${b}`).join(','),
    })
    if (o.ps != null && o.pe != null) p.set('p', `${o.ps}-${o.pe}`)
    if (o.z) p.set('z', String(o.z))
    if (o.bg === 'custom') {
        p.set('bc', o.bc)
        if (o.bp) p.set('bp', o.bp)
        if (o.g1) p.set('c1', o.g1)
        if (o.g2) p.set('c2', o.g2)
        if (o.bx.length) p.set('bx', serializeBg(o.bx.map(cleanElement)))
    }
    if (o.h) p.set('h', o.h)
    return p.toString()
}

/* ---------------- กติกาเลือกท่อน (ฝั่ง client) ---------------- */
export type Range = { s: number; e: number; ps?: number; pe?: number; more?: Seg[] } | null
/** ทุกช่วงที่เลือก เรียงลำดับ (ช่วงแรกคือ s–e) */
export const segsOf = (r: { s: number; e: number; more?: Seg[] }): Seg[] => [[r.s, r.e], ...(r.more ?? [])]
/** จำนวนช่องว่าง "…" ระหว่างช่วง */
export const gapsOf = (r: Range) => (r?.more?.length ?? 0)
/** (s,e) → ช่วงนี้พอดีการ์ดไหม */
export type Fits = (s: number, e: number) => boolean

export const makeFits = (units: readonly ShareUnit[], kind: ShareKindSize, layout: ShareLayout): Fits =>
    (s, e) => e - s + 1 <= MAX_ROWS && fillOf(units.slice(s, e + 1), kind, layout) <= 1

/** ท่อนที่อยู่ในการ์ดจริง (ถ้าเลือกเป็นบางประโยค = บล็อกที่ถูกตัดแล้ว) */
export const pickUnits = (units: readonly ShareUnit[], r: Range): ShareUnit[] => {
    if (!r) return []
    if (r.ps != null && r.pe != null && r.s === r.e && !r.more?.length) {
        const u = units[r.s]
        return u ? [subUnit(u, r.ps, r.pe)] : [] // ดัชนีเกินจำนวนท่อน (เช่น ลิงก์เก่าหลังแก้บทความ) = ไม่มีท่อน ไม่ throw
    }
    return segsOf(r).flatMap(([a, b]) => units.slice(a, b + 1))
}
export const rangeFill = (units: readonly ShareUnit[], r: Range, kind: ShareKindSize, layout: ShareLayout) =>
    r ? fillOf(pickUnits(units, r), kind, layout, gapsOf(r)) : 0

/** หลายช่วง (Plus) พอดีการ์ดไหม */
export const segsFit = (units: readonly ShareUnit[], segs: readonly Seg[], kind: ShareKindSize, layout: ShareLayout) =>
    segs.length > 0 && segs.length <= MAX_SEGS && segCount(segs) <= MAX_ROWS &&
    fillOf(segs.flatMap(([a, b]) => units.slice(a, b + 1)), kind, layout, segs.length - 1) <= 1

/**
 * โหมดหลายช่วง (Plus): กดแถว = สลับเลือก/ไม่เลือกทีละแถว; ช่วงที่ติดกันรวมเป็นช่วงเดียวเอง
 * ไม่พอดีการ์ด/เกินจำนวนช่วง = blocked
 */
export function toggleRowMulti(r: Range, i: number, fitsSegs: (segs: Seg[]) => boolean): { range: Range; blocked?: 'limit' | 'fit' } {
    const set = new Set<number>()
    if (r) for (const [a, b] of segsOf(r)) for (let k = a; k <= b; k++) set.add(k)
    if (set.has(i)) set.delete(i); else set.add(i)
    if (!set.size) return { range: null }
    const idx = [...set].sort((x, y) => x - y)
    const segs: Seg[] = []
    for (const k of idx) {
        const last = segs[segs.length - 1]
        if (last && k === last[1] + 1) last[1] = k
        else segs.push([k, k])
    }
    if (segs.length > MAX_SEGS) return { range: r, blocked: 'limit' }
    if (!fitsSegs(segs)) return { range: r, blocked: 'fit' }
    return { range: { s: segs[0][0], e: segs[0][1], ...(segs.length > 1 ? { more: segs.slice(1) } : {}) } }
}

/** (a,b) = ประโยคที่เลือกในบล็อกนี้ → พอดีการ์ดไหม */
export type PartFits = (a: number, b: number) => boolean
export const makePartFits = (u: ShareUnit, kind: ShareKindSize, layout: ShareLayout): PartFits =>
    (a, b) => fillOf([subUnit(u, a, b)], kind, layout) <= 1

/** กดชิปประโยค k: ปฏิบัติเหมือนกดแถว — กดขอบ = หด, กดข้างใน = เริ่มใหม่, กดนอกช่วง = ขยาย; เต็มทุกประโยค = ไม่มีส่วนย่อย */
export function toggleSentence(r: NonNullable<Range>, k: number, count: number, fits: PartFits): { range: NonNullable<Range>; blocked?: boolean } {
    const a = r.ps ?? 0, b = r.pe ?? count - 1
    let na = a, nb = b
    if (k >= a && k <= b) {
        if (a === b) { na = 0; nb = count - 1 }
        else if (k === a) na = a + 1
        else if (k === b) nb = b - 1
        else { na = k; nb = k }
    } else { na = Math.min(a, k); nb = Math.max(b, k) }
    if (!fits(na, nb)) return { range: r, blocked: true }
    const full = na === 0 && nb === count - 1
    return { range: { s: r.s, e: r.e, ...(full ? {} : { ps: na, pe: nb }) } }
}

/** บล็อกยาวเกินการ์ดแต่มีหลายประโยค: เริ่มที่ประโยคแรก ๆ ที่พอดี (null = แม้ประโยคแรกก็ไม่พอดี) */
export function partialStart(i: number, count: number, fits: PartFits): NonNullable<Range> | null {
    let b = -1
    for (let k = 0; k < count && fits(0, k); k++) b = k
    return b < 0 ? null : { s: i, e: i, ps: 0, pe: b }
}

/** กดแถว i: ขยายช่วงให้ครอบแถวนั้น / กดขอบช่วง = หดทีละแถว / กดข้างในช่วง = เริ่มใหม่ที่แถวนั้น */
export function toggleRow(r: Range, i: number, fits: Fits): { range: Range; blocked?: boolean } {
    if (!r) return fits(i, i) ? { range: { s: i, e: i } } : { range: r, blocked: true }
    if (i >= r.s && i <= r.e) {
        if (r.s === r.e) return { range: null }
        if (i === r.s) return { range: { s: r.s + 1, e: r.e } }
        if (i === r.e) return { range: { s: r.s, e: r.e - 1 } }
        return fits(i, i) ? { range: { s: i, e: i } } : { range: r, blocked: true }
    }
    const s = Math.min(i, r.s)
    const e = Math.max(i, r.e)
    return fits(s, e) ? { range: { s, e } } : { range: r, blocked: true }
}

/** ตัดท้ายช่วงที่เลือกให้พอดี (ไม่เปลี่ยนก็คืน object เดิม กัน effect ยิงพรีวิวซ้ำ); เลือกเป็นบางประโยค = ตรวจด้วย partFits */
export function fitRange(r: Range, fits: Fits, partFits?: (i: number) => PartFits, fitsSegs?: (segs: Seg[]) => boolean): Range {
    if (!r) return null
    if (r.more?.length) {
        // หลายช่วง: ไม่พอดี = ทิ้งช่วงท้ายสุดทีละช่วงจนพอดี
        const segs = segsOf(r)
        while (segs.length > 1 && !(fitsSegs ? fitsSegs(segs) : false)) segs.pop()
        if (segs.length === (r.more.length + 1)) return r
        return fitRange({ s: segs[0][0], e: segs[0][1], ...(segs.length > 1 ? { more: segs.slice(1) } : {}) }, fits, partFits, fitsSegs)
    }
    if (r.ps != null && r.pe != null) {
        if (!partFits) return r
        const pf = partFits(r.s)
        let pe = r.pe
        while (pe >= r.ps && !pf(r.ps, pe)) pe--
        return pe < r.ps ? null : pe === r.pe ? r : { ...r, pe }
    }
    const s = r.s // s ไม่เปลี่ยน ตัดเฉพาะท้ายช่วง (e)
    let e = r.e
    while (e >= s && !fits(s, e)) e--
    if (e < s) return null
    return e === r.e ? r : { s, e }
}

/** ค่าเริ่มต้น: คำคมแรกที่พอดี ไม่งั้นย่อหน้า/กลอนแรกที่ยาวพอและพอดี */
export function defaultRange(units: readonly ShareUnit[], fits: Fits): Range {
    const ok = (u: ShareUnit) => u.n >= 12 && fits(u.i, u.i)
    const u = units.find((x) => x.kind === 'pullQuote' && ok(x))
        ?? units.find((x) => (x.kind === 'paragraph' || x.kind === 'verse') && x.n >= 20 && ok(x))
        ?? units.find(ok)
    return u ? { s: u.i, e: u.i } : null
}

/* ---------- ฟีเจอร์ Plus ที่ถูกใช้ในตัวเลือกนี้ ---------- */
export type PlusUse = { customBg: boolean; layouts: boolean; multi: boolean }
export const plusUsed = (o: ShareOptions): PlusUse => ({
    customBg: o.bg === 'custom',
    layouts: PLUS_LAYOUTS.includes(o.layout),
    multi: !!o.more?.length,
})
export const anyPlus = (u: PlusUse) => u.customBg || u.layouts || u.multi

/** ลดระดับตัวเลือกให้เหลือเฉพาะที่ใช้ฟรีได้ (รูปพรีวิวลิงก์ที่ไม่มีลายเซ็น): พื้น mood, layout quote, ช่วงแรกช่วงเดียว */
export function stripPlus(o: ShareOptions): ShareOptions {
    return {
        ...o,
        bg: o.bg === 'custom' ? 'mood' : o.bg,
        layout: PLUS_LAYOUTS.includes(o.layout) ? 'quote' : o.layout,
        more: undefined,
        h: o.more?.length ? undefined : o.h, // ช่วงถูกตัด → hash เดิมไม่ตรง ข้ามการตรวจ
    }
}

/** ส่วน "สไตล์" ล้วน ๆ (ไม่รวมท่อนที่เลือก) สำหรับพรีเซ็ต: คืน query string */
export function styleQuery(st: ShareStyle): string {
    const q = new URLSearchParams(toQuery({ ...st, s: 0, e: 0 }))
    for (const k of ['r', 'h', 'p']) q.delete(k)
    return q.toString()
}
export function styleFromQuery(q: string): ShareStyle {
    const o = parseOptions(new URLSearchParams(q))
    const { s: _s, e: _e, more: _m, h: _h, ps: _ps, pe: _pe, ...style } = o
    void _s; void _e; void _m; void _h; void _ps; void _pe
    return style
}

/**
 * เลขเวอร์ชันของหน้าตาการ์ด: เปลี่ยนเมื่อแก้ดีไซน์ เพื่อล้างแคช (ผ่าน &v=)
 * 8 = เปลี่ยนเกณฑ์พื้นสว่าง/มืดของสีพื้นหลังที่เลือกเอง (LIGHT_BG_LUMINANCE)
 */
export const ARTICLE_CARD_V = 8

/* ---------- Phase 2: รูปพรีวิวของลิงก์ที่แชร์ (og:image) ---------- */
/** ค่ามาตรฐานของคำขอ og: ขนาด og, ไม่มีบรรทัดเพลง — ใช้ทั้งตอนเซ็นลายเซ็น, สร้าง metadata และ route ให้ตรงกันเสมอ */
export const ogOptions = (o: ShareOptions): ShareOptions => ({ ...o, kind: 'og', music: false })
export const ogQuery = (o: ShareOptions) => toQuery(ogOptions(o))