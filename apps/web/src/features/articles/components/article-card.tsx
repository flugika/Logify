/* eslint-disable @next/next/no-img-element */
import type { CSSProperties } from 'react'
import { ImageResponse } from 'next/og'
import { getArticle, getCategories, getClip, getMoods } from '@/lib/data'
import { PALETTE, type ColorToken } from '@/lib/palette'
import { DROPCAP_MIN, dropCapLen } from '@/lib/drop-cap'
import { moodPalette } from '@/features/articles/lib/mood-palette'
import { loadFonts } from '@/lib/og/fonts'
import { extractUnits, selectionHash, subUnit, type Run, type ShareUnit } from '../lib/share/share-units'
import { customPalette, segsOf, type ShareOptions } from '../lib/share/share-options'
import { LOGO_FULL } from '@/lib/og/logo-full'
import { GAP_EM, geometry, isPaperLike, layoutUnits, planFit, showQuoteMark, type Tier } from '../lib/share/share-fit'
import { BG_DEFAULT, bgNodes } from '../lib/share/share-bg'

// ⚠️ ตรวจชื่อ bucket ให้ตรงโปรเจกต์
const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL
const avatarUrl = (path?: string | null) =>
    path ? (/^https?:/.test(path) ? path : `${SUPABASE}/storage/v1/object/public/avatars/${path}`) : null
const coverUrl = (path?: string | null) =>
    path ? (/^https?:/.test(path) ? path : `${SUPABASE}/storage/v1/object/public/article-covers/${path}`) : null

const rgb = (v: string, a = 1) => `rgba(${v},${a})`
const S = (x: Record<string, unknown>) => x as CSSProperties

// ค่าเดียวกับ globals.css (--bg --surface --text --primary --primary-fg)
const TONES = {
    dark: { bg: '32,39,52', surface: '54,65,90', ink: '248,234,220', primary: '243,210,175', primaryFg: '32,39,52' },
    light: { bg: '248,234,220', surface: '255,248,240', ink: '32,39,52', primary: '9,37,28', primaryFg: '248,234,220' },
}
const tone = (t: ShareOptions['theme']) => TONES[t]

// --c-* ของโหมดสว่างตาม globals.css (โหมดมืดใช้ PALETTE[].dark)
const LIGHT: Record<string, string> = {
    accent: '165,87,4', teal: '24,116,110', indigo: '62,80,158', wine: '152,34,52', olive: '96,114,32', plum: '135,70,140',
}
const accentOf = (name: string, theme: ShareOptions['theme']) =>
    theme === 'dark' ? (PALETTE[name as ColorToken] ?? PALETTE.accent).dark : (LIGHT[name] ?? LIGHT.accent)
const mix = (a: string, b: string, wa: number) => {
    const x = a.split(',').map(Number), y = b.split(',').map(Number)
    return x.map((v, i) => Math.round(v * wa + y[i] * (1 - wa))).join(',')
}

/* ---------- ข้อความ rich: ตัดเป็นคำ (Intl.Segmenter) แล้วเรียงด้วย flex-wrap ---------- */
const seg = new Intl.Segmenter('th', { granularity: 'word' })
function words(t: string): string[] {
    const out: string[] = []
    for (const x of seg.segment(t)) {
        if (!x.isWordLike && /^\s+$/.test(x.segment) && out.length) out[out.length - 1] += x.segment
        else out.push(x.segment)
    }
    return out
}

function toLines(runs: Run[]): Run[][] {
    const lines: Run[][] = [[]]
    for (const r of runs) {
        r.t.split('\n').forEach((p, k) => {
            if (k > 0) lines.push([])
            if (p) lines[lines.length - 1].push({ ...r, t: p })
        })
    }
    return lines.filter((l) => l.length)
}

type Ctx = {
    fs: number; rem: (x: number) => number; theme: ShareOptions['theme']; family: string
    ink: string; surface: string; primary: string; primaryFg: string
    m: string; m2: string; tok: (n: string) => string
    k: number // ตัวคูณของส่วนตกแต่ง (full 1 / compact .7 / tight .5)
}
type Item = Run & { dc?: 1 }

type LineOpts = {
    size: number; weight: number; family: string; justify: string
    color?: string; lh?: number; italic?: boolean; fill?: boolean; baseline?: boolean
}

function itemStyle(r: Item, c: Ctx, o: LineOpts): CSSProperties {
    const col = r.c ? c.tok(r.c) : null
    return S({
        display: 'flex',
        whiteSpace: 'pre',
        fontFamily: r.dc ? 'Serif' : o.family,
        fontWeight: r.dc || r.b ? 700 : o.weight,
        fontSize: r.dc ? Math.round(o.size * 2.3) : o.size,
        lineHeight: r.dc ? 1 : (o.lh ?? 1.75),
        color: r.dc ? `rgb(${c.m})` : col ? `rgb(${col})` : (o.color ?? `rgb(${c.ink})`),
        textDecoration: r.s ? 'line-through' : 'none',
        ...(r.i || o.italic ? { transform: 'skewX(-9deg)' } : {}),
        // เหมือน .hl-*: แถบมาร์คเกอร์ครึ่งล่างของบรรทัด
        ...(r.h ? { backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0) 50%, ${rgb(c.tok(r.h), 0.4)} 50%, ${rgb(c.tok(r.h), 0.4)} 94%, rgba(0,0,0,0) 94%)`, borderRadius: Math.round(o.size * 0.25), paddingLeft: Math.round(o.size * 0.14), paddingRight: Math.round(o.size * 0.14) } : {}),
    })
}

function lineEl(runs: Item[], c: Ctx, o: LineOpts, key: number) {
    return (
        <div key={key} style={S({ display: 'flex', flexWrap: 'wrap', justifyContent: o.justify, ...(o.baseline ? { alignItems: 'baseline' } : {}), ...(o.fill === false ? {} : { width: '100%' }) })}>
            {runs.flatMap((r, ri) => words(r.t).map((w, wi) => (
                <div key={`${ri}.${wi}`} style={itemStyle(r, c, o)}>{w}</div>
            )))}
        </div>
    )
}

function withDropcap(runs: Run[]): Item[] {
    const first = runs[0]
    if (!first) return runs
    const len = dropCapLen(first.t)
    if (len <= 0 || len >= first.t.length) return runs
    return [{ ...first, t: first.t.slice(0, len), dc: 1 }, { ...first, t: first.t.slice(len) }, ...runs.slice(1)]
}

// ♪ / ♫ (ฟอนต์ไม่มีสัญลักษณ์นี้ จึงวาดเป็น SVG)
const note = (kind: 'a' | 'b', color: string, size: number) =>
    kind === 'a' ? (
        <svg width={size} height={size} viewBox="0 0 24 24">
            <ellipse cx="8" cy="18" rx="4.2" ry="3.2" fill={color} />
            <path d="M11.8 17.5V4.5c0 3.2 7 3.2 7 9" stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
    ) : (
        <svg width={size} height={size} viewBox="0 0 24 24">
            <ellipse cx="6.5" cy="18" rx="3.6" ry="2.8" fill={color} />
            <ellipse cx="17" cy="16" rx="3.6" ry="2.8" fill={color} />
            <path d="M10 17.5V6.5l10.5-2.5v12M10 9l10.5-2.5" stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
    )

function blockEl(u: ShareUnit, c: Ctx, tier: Tier, centerDefault: boolean) {
    const { rem, fs, k } = c
    const align = u.align ?? (centerDefault ? 'center' : 'left')
    const just = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start'
    const lines = (runs: Item[], o: Partial<LineOpts> = {}) =>
        toLines(runs).map((ln, i) => lineEl(ln, c, { size: fs, weight: 400, family: c.family, justify: just, ...o }, i))
    const col = (kids: unknown, style: Record<string, unknown> = {}) => (
        <div key={u.i} style={S({ display: 'flex', flexDirection: 'column', width: '100%', ...style })}>{kids as never}</div>
    )

    switch (u.kind) {
        case 'heading': {
            const h3 = u.level === 3
            const size = Math.round(fs * (h3 ? 1.16 : 1.64))
            const barJust = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start'
            return col([
                ...lines(u.runs, { size, weight: 700, family: 'Serif', lh: h3 ? 1.5 : 1.4 }),
                ...(h3 ? [] : [(
                    <div key="bar" style={S({ display: 'flex', width: '100%', justifyContent: barJust, marginTop: rem(0.6) })}>
                        <div style={S({ display: 'flex', width: rem(2.75), height: 3, borderRadius: 9999, backgroundImage: `linear-gradient(90deg, rgb(${c.m}), rgb(${c.m2}))` })} />
                    </div>
                )]),
            ])
        }

        case 'dialogue': {
            // เส้น — “ — บน, เส้น — ” — ล่าง ข้อความกลาง ตัวเอียงสีจาง (ตาม .dialogue)
            const mk = (ch: string, top: boolean) => (
                <div key={top ? 'top' : 'bot'} style={S({ display: 'flex', width: '100%', height: rem(3 * k + 0.4), marginTop: top ? 0 : rem(0.5), marginBottom: top ? rem(0.5) : 0, justifyContent: 'center' })}>
                    <div style={S({ display: 'flex', flexGrow: 1, height: 2, marginTop: rem(1.7 * k), backgroundColor: rgb(c.ink, 0.75) })} />
                    <div style={S({ display: 'flex', width: rem(5 * k + 0.5), justifyContent: 'center', fontFamily: 'Serif', fontWeight: 700, fontSize: rem(4 * k), lineHeight: 1.15, color: rgb(c.ink, 0.75) })}>{ch}</div>
                    <div style={S({ display: 'flex', flexGrow: 1, height: 2, marginTop: rem(1.7 * k), backgroundColor: rgb(c.ink, 0.75) })} />
                </div>
            )
            return col([
                mk('“', true),
                <div key="txt" style={S({ display: 'flex', flexDirection: 'column', width: '100%', paddingLeft: rem(1), paddingRight: rem(1) })}>
                    {lines(u.runs, { justify: 'center', italic: true, lh: 1.9, color: rgb(c.ink, 0.7) })}
                </div>,
                mk('”', false),
            ], { marginTop: rem(0.6), marginBottom: rem(0.6) })
        }

        case 'pullQuote':
            // แถบไล่สี m → m2 ด้านซ้าย + serif ตัวหนา (ตาม .pullquote)
            return (
                <div key={u.i} style={S({ display: 'flex', width: '100%', marginTop: rem(0.6), marginBottom: rem(0.6) })}>
                    <div style={S({ display: 'flex', width: 4, backgroundImage: `linear-gradient(180deg, rgb(${c.m}), rgb(${c.m2}))` })} />
                    <div style={S({ display: 'flex', flexDirection: 'column', flexGrow: 1, paddingLeft: rem(1.5 * Math.max(k, 0.7)), paddingTop: rem(0.25), paddingBottom: rem(0.25) })}>
                        {lines(u.runs, { size: Math.round(fs * 1.38), weight: 700, family: 'Serif', lh: 1.7, justify: 'flex-start' })}
                    </div>
                </div>
            )

        case 'letter': {
            // กระดาษมีบรรทัด + เส้นขอบแดง + เทปกาวมุมบน (ตาม .letter)
            const size = Math.round(fs * 0.93)
            const L = rem(2)
            const paper = `rgb(${mix(c.surface, c.tok('olive'), 0.82)})`
            const full = k >= 0.7
            return (
                <div key={u.i} style={S({ display: 'flex', width: '100%', marginTop: rem(0.9), marginBottom: rem(0.6), transform: 'rotate(-0.4deg)' })}>
                    <div style={S({ display: 'flex', position: 'relative', width: '100%', borderRadius: rem(0.5), backgroundColor: paper, paddingTop: rem(1), paddingBottom: rem(1), paddingRight: rem(1.5), paddingLeft: rem(full ? 3.4 : 1.6), boxShadow: '0 18px 30px -22px rgba(0,0,0,0.55)' })}>
                        {full && <div style={S({ display: 'flex', position: 'absolute', left: rem(1), right: 0, top: rem(1), bottom: 0, backgroundImage: `repeating-linear-gradient(180deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) ${L - 1}px, ${rgb(c.ink, 0.1)} ${L - 1}px, ${rgb(c.ink, 0.1)} ${L}px)` })} />}
                        {full && <div style={S({ display: 'flex', position: 'absolute', left: rem(2.6), top: 0, bottom: 0, width: 1, backgroundColor: rgb(c.tok('wine'), 0.4) })} />}
                        {full && <div style={S({ display: 'flex', position: 'absolute', top: -rem(0.7), left: '50%', marginLeft: -rem(2.5), width: rem(5), height: rem(1.5), backgroundColor: rgb(c.tok('olive'), 0.45), transform: 'rotate(-2deg)' })} />}
                        <div style={S({ display: 'flex', flexDirection: 'column', width: '100%' })}>
                            {lines(u.runs, { size, lh: L / size, justify: 'flex-start' })}
                        </div>
                    </div>
                </div>
            )
        }

        case 'verse': {
            // ช่องซ้าย: ♪ บน, เส้นประ, ♫ ล่าง (ตาม .verse)
            const size = Math.round(fs * 0.944)
            const lh = rem(2.2)
            return (
                <div key={u.i} style={S({ display: 'flex', width: '100%', marginTop: rem(0.6), marginBottom: rem(0.6), paddingTop: rem(0.35), paddingBottom: rem(0.35) })}>
                    <div style={S({ display: 'flex', flexDirection: 'column', alignItems: 'center', width: rem(2.6), flexShrink: 0 })}>
                        <div style={S({ display: 'flex', height: lh, alignItems: 'center' })}>{note('a', `rgb(${c.m})`, rem(1.35))}</div>
                        <div style={S({ display: 'flex', flexGrow: 1, width: 2, minHeight: rem(0.5), backgroundImage: `repeating-linear-gradient(180deg, ${rgb(c.m, 0.6)} 0px, ${rgb(c.m, 0.6)} 5px, rgba(0,0,0,0) 5px, rgba(0,0,0,0) 11px)` })} />
                        <div style={S({ display: 'flex', height: lh, alignItems: 'center' })}>{note('b', `rgb(${c.m2})`, rem(1.35))}</div>
                    </div>
                    <div style={S({ display: 'flex', flexDirection: 'column', flexGrow: 1, paddingLeft: rem(0.8), justifyContent: 'center' })}>
                        {lines(u.runs, { size, family: 'Serif', italic: true, lh: lh / size, justify: 'flex-start' })}
                    </div>
                </div>
            )
        }

        case 'chat': {
            // ฟอง in = พื้น text 9% / out = สี primary (ตาม .chat)
            const out = u.side === 'out'
            const size = Math.round(fs * 0.889)
            return (
                <div key={u.i} style={S({ display: 'flex', width: '100%', justifyContent: out ? 'flex-end' : 'flex-start' })}>
                    <div style={S({
                        display: 'flex', flexDirection: 'column', maxWidth: '78%', minWidth: rem(3.2),
                        paddingTop: rem(0.5), paddingBottom: rem(0.5), paddingLeft: rem(1), paddingRight: rem(1),
                        borderRadius: rem(1.3), ...(out ? { borderBottomRightRadius: rem(0.35) } : { borderBottomLeftRadius: rem(0.35) }),
                        backgroundColor: out ? `rgb(${c.primary})` : rgb(c.ink, 0.09),
                    })}>
                        {lines(u.runs, { size, lh: 1.7, fill: false, justify: 'flex-start', color: out ? `rgb(${c.primaryFg})` : `rgb(${c.ink})` })}
                    </div>
                </div>
            )
        }

        default: {
            const drop = tier === 'full' && !!u.dropcap && u.n >= DROPCAP_MIN
            return col(lines(drop ? withDropcap(u.runs) : u.runs, { baseline: drop }))
        }
    }
}

export type ArticleCardResult = { res: ImageResponse } | { error: 'not_found' | 'bad_range' | 'too_long' | 'stale' }

/** เก็บผลลัพธ์ข้ามคำขอในอินสแตนซ์เดียวกัน (taxonomy แทบไม่เปลี่ยน → ไม่ต้อง query ใหม่ทุกครั้งที่ผู้ใช้ปรับการ์ด) */
function memo<T>(fn: () => Promise<T>, ttl: number): () => Promise<T> {
    let hold: { at: number; p: Promise<T> } | null = null
    return () => {
        if (hold && Date.now() - hold.at < ttl) return hold.p
        const p = fn()
        const mine = { at: Date.now(), p }
        hold = mine
        p.catch(() => { if (hold === mine) hold = null }) // ล้มเหลว = ไม่จำ ลองใหม่คำขอหน้า
        return p
    }
}
const taxonomy = memo(() => Promise.all([getMoods(), getCategories()]), 5 * 60_000)

/** ปกที่แปลงแล้ว (fetch + sharp resize/blur เป็นงานหนักที่สุดของพื้นหลังแบบ "ปก") — จำ 12 ใบล่าสุด 10 นาที */
const coverCache = new Map<string, { at: number; v: string }>()
const COVER_TTL = 10 * 60_000
const COVER_MAX = 12

/** satori โหลด webp ไม่ได้ → ดึงภาพปกมาแปลงเป็น JPEG (ปรับขนาด + เบลอเล็กน้อย) เป็น data URI; ล้มเหลว = null (ใช้พื้นหลังสีแทน) */
async function coverData(url: string, W: number, H: number, blur = 6): Promise<string | null> {
    const key = `${url}|${W}x${H}|${blur}`
    const hit = coverCache.get(key)
    if (hit && Date.now() - hit.at < COVER_TTL) { coverCache.delete(key); coverCache.set(key, hit); return hit.v }
    try {
        const r = await fetch(url)
        if (!r.ok) return null
        // sharp: `pnpm add sharp` (pnpm ไม่ยก dependency ของ next ขึ้นมาให้เรียกตรง ๆ)
        const { default: sharp } = await import('sharp')
        let img = sharp(Buffer.from(await r.arrayBuffer())).resize(W, H, { fit: 'cover' })
        if (blur > 0) img = img.blur(blur)
        const out = await img.modulate({ saturation: 1.12 }).jpeg({ quality: 82 }).toBuffer()
        const v = `data:image/jpeg;base64,${out.toString('base64')}`
        coverCache.set(key, { at: Date.now(), v })
        while (coverCache.size > COVER_MAX) coverCache.delete(coverCache.keys().next().value!)
        return v
    } catch { return null }
}

type NativeFont = { name: string; data: ArrayBuffer | Buffer; weight: 400 | 700; style: 'normal' }
type ResvgMod = {
    Resvg: new (svg: string, o: unknown) => { render(): { asPng(): Uint8Array } }
    renderAsync?: (svg: string, o: unknown) => Promise<{ asPng(): Uint8Array }>
}

/**
 * ทางเลือกที่เร็วกว่า (ต้องเปิดด้วย SHARE_RENDERER=native + ติดตั้ง satori และ @resvg/resvg-js):
 * satori วาดเลย์เอาต์เป็น SVG ขนาดเต็มเหมือนเดิมทุกอย่าง แล้ว resvg แบบ native แรสเตอร์ + ย่อ/ขยายตามต้องการด้วย fitTo
 * (เวกเตอร์จึงคมทั้ง 2× และพรีวิวย่อ ไม่ต้องใช้ transform) ล้มเหลวที่ใดก็ตาม ผู้เรียกจะถอยไปใช้ ImageResponse เดิม
 */
async function renderNative(node: unknown, W: number, H: number, outW: number, fonts: NativeFont[]): Promise<Uint8Array> {
    const timing = process.env.SHARE_TIMING === '1'
    const t0 = performance.now()
    const [sat, resvg] = await Promise.all([import('satori'), import('@resvg/resvg-js')])
    const satori = sat.default as unknown as (n: unknown, o: unknown) => Promise<string>
    const svg = await satori(node, { width: W, height: H, fonts })
    const t1 = performance.now()
    const mod = resvg as unknown as ResvgMod
    const o = { fitTo: { mode: 'width', value: outW }, font: { loadSystemFonts: false } }
    // renderAsync รันนอกเธรดหลัก (ไม่บล็อกคำขออื่น); ไม่มีก็ใช้แบบ sync
    const img = mod.renderAsync ? await mod.renderAsync(svg, o) : new mod.Resvg(svg, o).render()
    const png = img.asPng()
    if (timing) console.log(`[card-timing]   native satori ${Math.round(t1 - t0)}ms · resvg ${Math.round(performance.now() - t1)}ms · png ${(png.byteLength / 1024).toFixed(0)}KB · ${outW}px`)
    return png
}

/** scale 2 = ดาวน์โหลดความละเอียด 2× (Plus): วาดเลย์เอาต์เดิมแล้วขยาย vector ก่อนแรสเตอร์ ตัวอักษรจึงคมจริง */
export async function renderArticleCard(slug: string, o: ShareOptions, opt: { scale?: 1 | 2; preview?: boolean } = {}): Promise<ArticleCardResult> {
    const scale = opt.scale === 2 ? 2 : 1
    const cust = o.bg === 'custom' ? customPalette(o.bc, o.bp, o.g1, o.g2) : null
    const paperLike = isPaperLike(o.layout)
    const theme: ShareOptions['theme'] = cust ? (cust.light ? 'light' : 'dark') : o.theme // พื้นสว่าง/มืดกำหนดสีตัวอักษรอัตโนมัติ
    // งานที่ไม่ขึ้นกับบทความ เริ่มพร้อม getArticle (เดิมรอทีละขั้น)
    const T0 = performance.now()
    const pre = Promise.all([taxonomy(), loadFonts()])
    pre.catch(() => { }) // คำขอที่ถูกปฏิเสธก่อนใช้ผลจะไม่ทำให้เกิด unhandled rejection
    const a = await getArticle(slug) // กรองเฉพาะ published/public/ไม่ถูกลบ อยู่ใน getArticle แล้ว
    const T1 = performance.now()
    if (!a) return { error: 'not_found' }

    const units = extractUnits(a.content)
    const segs = segsOf(o)
    if (!units.length || segs.some(([x, y]) => x < 0 || y >= units.length || x > y)) return { error: 'bad_range' }
    if (o.h && selectionHash(units, segs) !== o.h) return { error: 'stale' } // นักเขียนแก้ข้อความช่วงนี้หลังสร้างลิงก์/การ์ด
    let picked: ShareUnit[] = []
    const breaks = new Set<number>() // ตำแหน่งใน picked ที่ตามด้วย "…" (ข้ามส่วนที่ไม่ได้เลือก)
    segs.forEach(([x, y], k) => {
        picked = picked.concat(units.slice(x, y + 1))
        if (k < segs.length - 1) breaks.add(picked.length - 1)
    })
    if (o.ps != null && o.pe != null && !o.more?.length) { // เลือกเป็นบางประโยคของบล็อกเดียว
        const u = units[o.s]
        if (o.s !== o.e || !u.sent || o.ps > o.pe || o.pe >= u.sent.length) return { error: 'stale' } // จำนวนประโยคเปลี่ยน = บทความถูกแก้
        picked = [subUnit(u, o.ps, o.pe)]
    }
    // ตัวประมาณพื้นที่ตัวเดียวกับ client: ไม่พอดี = ปฏิเสธ (ไม่ตัดท้ายเงียบ ๆ)
    const fit = planFit(picked, o.kind, o.layout, o.z, breaks.size)
    if (!fit) return { error: 'too_long' }

    const T2 = performance.now()
    const G = geometry(o.kind, o.layout)
    const { W, H, base, pad, record, wide, artSize, textW, textH, footer } = G
    const T = { ...tone(theme), ...(cust ? { bg: cust.bg } : {}) }
    const PAPER = { ink: '32,39,52', surface: '255,248,240', primary: '9,37,28', primaryFg: '248,234,220', sheet: '255,251,244' } // กระดาษ/โพลารอยด์: ตัวอักษรเข้มบนพื้นสว่างเสมอ
    const pw = G.card.w - G.frame * 2
    const coverSrc = o.bg === 'cover' ? coverUrl(a.cover_path) : null
    const photoSrc = o.layout === 'polaroid' && a.cover_path ? coverUrl(a.cover_path) : null
    const [clip, [[moods, cats], fonts], cover, photo] = await Promise.all([
        getClip(a.clip_id),
        pre,
        coverSrc ? coverData(coverSrc, W, H) : null,
        photoSrc ? coverData(photoSrc, Math.round(pw * scale), Math.round(G.photoH * scale), 0) : null,
    ])
    const cat = cats.find((c) => c.slug === a.category)
    const pal = moodPalette(a.moods.flatMap((m) => moods.find((y) => y.slug === m)?.color_token ?? []), cat?.color_token).tokens
    // พื้นแบบกำหนดเอง: แสงใช้คู่สีของพาเลตต์; สีตกแต่งตัวอักษรเอนเข้าหา ink บนพื้นสว่างเพื่อให้อ่านออก
    const legible = (v: string) => (theme === 'light' ? mix(v, T.ink, 0.6) : v)
    const c1 = cust ? legible(cust.g1) : accentOf(pal[0], theme)
    const c2 = cust ? legible(cust.g2) : accentOf(pal[1], theme)
    const c3 = cust ? mix(cust.g1, cust.g2, 0.5) : accentOf(pal[2], theme)
    const g1 = cust?.g1 ?? c1, g2 = cust?.g2 ?? c2

    if (process.env.SHARE_TIMING === '1') {
        console.log(`[card-timing]   getArticle ${Math.round(T1 - T0)}ms · units+fit ${Math.round(T2 - T1)}ms · clip/taxonomy/fonts/cover ${Math.round(performance.now() - T2)}ms`)
    }
    const serif = o.font === 'serif'
    const center = o.align === 'center'
    const music = o.music && clip ? `https://i.ytimg.com/vi/${clip.track.provider_track_id}/hqdefault.jpg` : null
    const av = avatarUrl(a.author.avatar_path)

    // พื้นที่ข้อความ (record กันที่ให้ภาพแผ่นเสียง) แล้วเลือกขนาดตัวอักษร + ระดับ decor
    const { fs, tier } = fit
    const markSize = Math.round(fs * 2.2)
    const showMark = showQuoteMark(picked, tier, o.layout)

    // กระดาษ/โพลารอยด์: ข้อความเป็นโทนสว่างเสมอ (ตัวอักษรเข้มบนกระดาษ) ไม่ว่าพื้นหลังจะมืดหรือสว่าง
    const tt: ShareOptions['theme'] = paperLike ? 'light' : theme
    const pm1 = cust ? mix(cust.g1, PAPER.ink, 0.5) : accentOf(pal[0], 'light')
    const pm2 = cust ? mix(cust.g2, PAPER.ink, 0.5) : accentOf(pal[1], 'light')
    const ctx: Ctx = {
        fs, rem: (x) => Math.round((x * 16 * fs) / 18), theme: tt, family: serif ? 'Serif' : 'Sans',
        ink: paperLike ? PAPER.ink : T.ink, surface: paperLike ? PAPER.surface : T.surface,
        primary: paperLike ? PAPER.primary : T.primary, primaryFg: paperLike ? PAPER.primaryFg : T.primaryFg,
        m: paperLike ? pm1 : c1, m2: paperLike ? pm2 : c2, tok: (n) => accentOf(n, tt),
        k: tier === 'full' ? 1 : tier === 'compact' ? 0.7 : 0.5,
    }

    const dk = theme === 'dark'
    const glow = (cx: string, cy: string, c: string, alpha: number, reach: number) =>
        `radial-gradient(circle at ${cx} ${cy}, ${rgb(c, alpha)} 0%, ${rgb(c, 0)} ${reach}%)`
    const fill = { display: 'flex', position: 'absolute', left: 0, top: 0, width: W, height: H } as const
    // วงคลื่นซ้อนกัน เหมือนร่องแผ่นเสียง กระจายจากมุมขวาล่าง
    const ringC = { x: W * 0.94, y: H * 1.04 }
    const rings = [0.36, 0.58, 0.82, 1.08, 1.36].map((m, i) => {
        const r = Math.round(base * m)
        return (
            <div key={i} style={{ display: 'flex', position: 'absolute', left: Math.round(ringC.x - r), top: Math.round(ringC.y - r), width: r * 2, height: r * 2, borderRadius: 9999, border: `${i === 1 ? 2 : 1.5}px solid ${rgb(T.ink, (dk ? 0.085 : 0.07) - i * 0.011)}` }} />
        )
    })
    const aurora = (
        <div style={{ ...fill, backgroundColor: `rgb(${T.bg})` }}>
            <div style={{ ...fill, backgroundImage: glow('10%', '6%', g1, dk ? 0.62 : 0.42, 62) }} />
            <div style={{ ...fill, backgroundImage: glow('96%', '30%', g2, dk ? 0.42 : 0.3, 52) }} />
            <div style={{ ...fill, backgroundImage: glow('22%', '104%', c3, dk ? 0.5 : 0.34, 60) }} />
            {rings}
            <div style={{ ...fill, backgroundImage: `linear-gradient(180deg, rgba(${T.bg},0) 55%, rgba(${T.bg},${dk ? 0.45 : 0.25}) 100%)` }} />
        </div>
    )
    const composed = cust ? (
        <div style={{ ...fill, backgroundColor: `rgb(${T.bg})` }}>
            {bgNodes(o.bx.length ? o.bx : BG_DEFAULT, W, H, { g1: cust.g1, g2: cust.g2, ink: T.ink }).map((n) => <div key={n.key} style={S(n.style)} />)}
            <div style={{ ...fill, backgroundImage: `linear-gradient(180deg, rgba(${T.bg},0) 55%, rgba(${T.bg},${dk ? 0.45 : 0.25}) 100%)` }} />
        </div>
    ) : null
    const coverBg = cover ? (
        <div style={{ ...fill, backgroundColor: `rgb(${T.bg})` }}>
            <img src={cover} width={W} height={H} style={{ objectFit: 'cover', position: 'absolute', left: 0, top: 0, width: W, height: H }} alt="" />
            <div style={{ ...fill, backgroundImage: `linear-gradient(180deg, rgba(${T.bg},${dk ? 0.3 : 0.2}) 0%, rgba(${T.bg},${dk ? 0.72 : 0.66}) 42%, rgba(${T.bg},0.94) 100%)` }} />
            <div style={{ ...fill, backgroundImage: glow('0%', '0%', c1, dk ? 0.38 : 0.28, 70) }} />
        </div>
    ) : null
    const backdrop = o.bg === 'plain'
        ? <div style={{ ...fill, backgroundColor: `rgb(${T.bg})` }} />
        : o.bg === 'custom' && composed ? composed
            : o.bg === 'cover' && coverBg ? coverBg : aurora // ไม่มีปก → ใช้สีอารมณ์แทน (ไม่ปล่อยให้เรียบ)

    // "…" คั่นระหว่างช่วงที่ไม่ต่อเนื่อง (ความสูงตรงกับตัวประมาณใน share-fit: GAP_EM − ช่องไฟปกติ)
    const colGap = Math.round(fs * (tier === 'tight' ? 0.4 : 0.6))
    const dot = Math.max(5, Math.round(fs * 0.15))
    const gapEl = (k: number) => (
        <div key={`gap${k}`} style={{ display: 'flex', width: '100%', height: Math.round(fs * GAP_EM - colGap), alignItems: 'center', justifyContent: center ? 'center' : 'flex-start', paddingLeft: center ? 0 : Math.round(fs * 0.1) }}>
            {[0, 1, 2].map((i) => <div key={i} style={{ display: 'flex', width: dot, height: dot, borderRadius: 9999, marginRight: i < 2 ? Math.round(fs * 0.32) : 0, backgroundColor: rgb(ctx.ink, 0.42) }} />)}
        </div>
    )
    const shown = layoutUnits(picked, o.layout)
    const body = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: colGap, width: textW, maxHeight: textH, overflow: 'hidden' }}>
            {shown.flatMap((u, k) => (breaks.has(k) ? [blockEl(u, ctx, tier, center), gapEl(k)] : [blockEl(u, ctx, tier, center)]))}
        </div>
    )

    const art = record ? (
        <div style={{ display: 'flex', position: 'relative', width: artSize * 1.3, height: artSize, flexShrink: 0 }}>
            <div style={{ display: 'flex', position: 'absolute', left: artSize * 0.3, top: artSize * 0.02, width: artSize * 0.96, height: artSize * 0.96, borderRadius: 999, background: '#0d0e12', border: `2px solid ${rgb(T.ink, 0.15)}`, alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ display: 'flex', width: artSize * 0.42, height: artSize * 0.42, borderRadius: 999, overflow: 'hidden', background: `rgb(${c2})`, alignItems: 'center', justifyContent: 'center' }}>
                    {music ? <img src={music} width={Math.round(artSize * 0.42 * 1.34)} height={Math.round(artSize * 0.42 * 1.34)} style={{ objectFit: 'cover' }} alt="" /> : null}
                </div>
            </div>
            <div style={{ display: 'flex', position: 'absolute', left: 0, top: 0, width: artSize, height: artSize, borderRadius: 14, overflow: 'hidden', background: `linear-gradient(135deg, rgb(${c1}), rgb(${c3}))`, boxShadow: '0 18px 40px rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
                {av ? <img src={av} width={artSize} height={artSize} style={{ objectFit: 'cover' }} alt="" /> : null}
            </div>
        </div>
    ) : null

    const quoteMark = showMark ? (
        <div style={{ display: 'flex', fontFamily: 'Serif', fontWeight: 700, fontSize: markSize, lineHeight: 0.8, color: rgb(c1, 0.9), marginBottom: Math.round(markSize * 0.1) }}>{'“'}</div>
    ) : null

    const logoH = Math.round(base * 0.05), logoW = Math.round((logoH * LOGO_FULL.w) / LOGO_FULL.h)
    const tr = clip?.track as { title?: string | null; artist?: string | null } | undefined
    const trackLine = o.music && tr?.title ? `${tr.title}${tr.artist ? ` · ${tr.artist}` : ''}` : null
    const meta = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: center ? 'center' : 'flex-start' }}>
            {o.title ? <div style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: W - pad * 2 - logoW - 40, fontFamily: 'Sans', fontWeight: 700, fontSize: 30, color: rgb(T.ink, 0.95) } as CSSProperties}>{`${a.title}`}</div> : null}
            {o.author && o.layout !== 'chat' ? <div style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: W - pad * 2 - logoW - 40, fontFamily: 'Sans', fontWeight: 400, fontSize: 24, color: rgb(T.ink, 0.7) }}>{`${a.author.pen_name}`}</div> : null}
            {trackLine ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                    {note('b', `rgb(${c2})`, 26)}
                    <div style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: W - pad * 2 - logoW - 40, fontFamily: 'Sans', fontWeight: 400, fontSize: 22, color: rgb(T.ink, 0.66) } as CSSProperties}>{trackLine}</div>
                </div>
            ) : null}
        </div>
    )

    const aInit = [...a.author.pen_name][0] ?? ''
    const sheetR = Math.round(base * 0.018)

    const content = o.layout === 'paper' ? (
        <div style={{ display: 'flex', position: 'absolute', left: G.area.x, top: G.area.y, width: G.area.w, height: G.area.h, transform: 'rotate(-0.7deg)' }}>
            <div style={{ display: 'flex', position: 'relative', width: G.area.w, height: G.area.h, borderRadius: sheetR, backgroundColor: `rgb(${PAPER.sheet})`, boxShadow: '0 34px 60px -30px rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' }}>
                {tier !== 'tight' && <div style={{ display: 'flex', position: 'absolute', left: Math.round(G.inner * 0.55), top: 0, bottom: 0, width: 1.5, backgroundColor: rgb(ctx.tok('wine'), 0.3) }} />}
                <div style={{ display: 'flex', position: 'absolute', top: -Math.round(base * 0.016), left: Math.round(G.area.w / 2 - base * 0.07), width: Math.round(base * 0.14), height: Math.round(base * 0.04), backgroundColor: rgb(pm1, 0.5), transform: 'rotate(-2deg)' }} />
                <div style={{ display: 'flex', flexDirection: 'column', width: textW, alignItems: center ? 'center' : 'flex-start' }}>{body}</div>
            </div>
        </div>
    ) : o.layout === 'chat' ? (
        <div style={{ display: 'flex', flexDirection: 'column', position: 'absolute', left: G.area.x, top: G.area.y, width: G.area.w, height: G.area.h }}>
            <div style={{ display: 'flex', alignItems: 'center', width: '100%', height: G.head, borderBottom: `1.5px solid ${rgb(T.ink, 0.14)}` }}>
                <div style={{ display: 'flex', width: Math.round(G.head * 0.62), height: Math.round(G.head * 0.62), borderRadius: 9999, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundImage: `linear-gradient(135deg, rgb(${c1}), rgb(${c3}))`, marginRight: Math.round(G.head * 0.2) }}>
                    {av ? <img src={av} width={Math.round(G.head * 0.62)} height={Math.round(G.head * 0.62)} style={{ objectFit: 'cover' }} alt="" /> : <div style={{ display: 'flex', fontFamily: 'Sans', fontWeight: 700, fontSize: Math.round(G.head * 0.3), color: `rgb(${T.bg})` }}>{aInit}</div>}
                </div>
                <div style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: G.area.w - G.head, fontFamily: 'Sans', fontWeight: 700, fontSize: Math.round(G.head * 0.29), color: `rgb(${T.ink})` }}>{a.author.pen_name}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', width: '100%', marginTop: Math.round(G.head * 0.2) }}>{body}</div>
        </div>
    ) : o.layout === 'polaroid' ? (
        <div style={{ display: 'flex', flexDirection: 'column', position: 'absolute', left: G.card.x, top: G.card.y, width: G.card.w, height: G.card.h, paddingLeft: G.frame, paddingTop: G.frame, borderRadius: 10, backgroundColor: `rgb(${PAPER.sheet})`, boxShadow: '0 38px 64px -28px rgba(0,0,0,0.7)', transform: 'rotate(-1.6deg)' }}>
            <div style={{ display: 'flex', position: 'relative', width: pw, height: G.photoH, overflow: 'hidden', backgroundImage: `linear-gradient(135deg, rgb(${g1}), rgb(${g2}))` }}>
                {photo
                    ? <img src={photo} width={pw} height={G.photoH} style={{ objectFit: 'cover', position: 'absolute', left: 0, top: 0, width: pw, height: G.photoH }} alt="" />
                    : <div style={{ ...fill, width: pw, height: G.photoH, backgroundImage: glow('25%', '20%', c3, 0.7, 70) }} />}
                <div style={{ display: 'flex', position: 'absolute', left: 0, top: 0, width: pw, height: G.photoH, border: '1.5px solid rgba(0,0,0,0.1)' }} />
            </div>
            <div style={{ display: 'flex', width: G.cap.w, height: G.cap.h, alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column', width: textW, alignItems: center ? 'center' : 'flex-start' }}>{body}</div>
            </div>
        </div>
    ) : (
        <div style={{ display: 'flex', position: 'absolute', left: pad, top: pad, width: W - pad * 2, height: H - pad * 2 - footer, flexDirection: record && wide ? 'row' : 'column', gap: Math.round(pad * 0.7), alignItems: record && wide ? 'center' : center ? 'center' : 'flex-start', justifyContent: record && wide ? 'flex-start' : 'center' }}>
            {art}
            <div style={{ display: 'flex', flexDirection: 'column', width: textW, flexShrink: 0, alignItems: center ? 'center' : 'flex-start' }}>
                {quoteMark}
                {body}
            </div>
        </div>
    )

    const root = (
        <div style={{ display: 'flex', flexDirection: 'column', width: W, height: H, position: 'relative', overflow: 'hidden' }}>
            {backdrop}

            {content}

            <div style={{ display: 'flex', position: 'absolute', left: pad, bottom: pad, width: W - pad * 2, flexDirection: 'row', justifyContent: o.logo || !center ? 'space-between' : 'center', alignItems: 'flex-end' }}>
                <div style={{ display: 'flex', maxWidth: W - pad * 2 - logoW - 40, overflow: 'hidden' }}>{meta}</div>
                {o.logo ? (
                    <div style={{ display: 'flex', flexShrink: 0, width: logoW, height: logoH, marginLeft: 24 }}>
                        <svg width={logoW} height={logoH} viewBox={`0 0 ${LOGO_FULL.w} ${LOGO_FULL.h}`}>
                            <path fill={`rgb(${T.ink})`} d={LOGO_FULL.ink} />
                            <path fill={`rgb(${accentOf('accent', theme)})`} d={LOGO_FULL.acc} />
                        </svg>
                    </div>
                ) : null}
            </div>
        </div>
    )

    const [sans, sansB, serifB, serifR] = fonts
    const out = scale === 2 ? (
        <div style={{ display: 'flex', position: 'relative', width: W * 2, height: H * 2, overflow: 'hidden' }}>
            <div style={{ display: 'flex', position: 'absolute', left: 0, top: 0, width: W, height: H, transform: 'scale(2)', transformOrigin: 'top left' }}>{root}</div>
        </div>
    ) : root
    const fontList: NativeFont[] = [
        { name: 'Sans', data: sans, weight: 400, style: 'normal' },
        { name: 'Sans', data: sansB, weight: 700, style: 'normal' },
        { name: 'Serif', data: serifB, weight: 700, style: 'normal' },
        { name: 'Serif', data: serifR, weight: 400, style: 'normal' },
    ]
    const cacheControl = process.env.NODE_ENV === 'production'
        ? 'public, max-age=60, s-maxage=3600, stale-while-revalidate=600'
        : 'no-store'
    if (process.env.SHARE_RENDERER === 'native') {
        try {
            // เลย์เอาต์คิดที่ W×H เสมอ; ขนาดไฟล์ = 2× (HD) / 0.6× (พรีวิวในหน้าแชร์) / 1×
            const outW = Math.round(W * (scale === 2 ? 2 : opt.preview ? 0.6 : 1))
            const png = await renderNative(root, W, H, outW, fontList)
            return { res: new Response(png as unknown as BodyInit, { headers: { 'Content-Type': 'image/png', 'Cache-Control': cacheControl } }) }
        } catch (err) {
            console.error('[article-card] native render failed → fallback to ImageResponse', err)
        }
    }
    const res = new ImageResponse(out, {
        width: W * scale, height: H * scale,
        fonts: fontList,
        headers: { 'Cache-Control': cacheControl },
    })
    return { res }
}