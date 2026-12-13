import { NextResponse, type NextRequest } from 'next/server'
import { renderArticleCard } from '@/features/articles/components/article-card'
import { anyPlus, ogOptions, parseOptions, plusUsed, stripPlus } from '@/features/articles/lib/share/share-options'
import { getShareEntitlements } from '@/features/articles/lib/share/share-entitlement'
import { verifyCard } from '@/features/articles/lib/share/share-sign'
import { resolveShareLink } from '@/features/articles/lib/share/share-links'
import { rateHit, type LimitScope } from '@/features/articles/lib/share/share-actor'

export const runtime = 'nodejs'

const SLUG = /^[^\s/\\]{1,200}$/
const ERR = { not_found: 404, bad_range: 400, too_long: 422, stale: 409 } as const

/**
 * GET /api/article-card/{slug}?kind=square&layout=quote&r=3-5&theme=dark&...&dl=1
 * - เรนเดอร์เฉพาะบทความที่เผยแพร่แล้วและเป็นสาธารณะ (getArticle กรองให้)
 * - ทุกพารามิเตอร์ถูก validate ใน parseOptions; ข้อความจำกัดด้วยเพดานตัวอักษรต่อขนาด
 * - จำกัดความถี่ต่อผู้เรียก (นับที่ DB): พรีวิว 60/นาที · ดาวน์โหลด 12/นาที · 2× 5/นาที · og 120/นาที → เกิน = 429 + Retry-After
 */
// ตั้ง SHARE_TIMING=1 ใน .env.local เพื่อดูว่าแต่ละขั้นกินกี่ ms (ปิดอยู่ตามค่าเริ่มต้น ไม่กระทบผลลัพธ์)
const TIMING = process.env.SHARE_TIMING === '1'

const limited = (wait: number) =>
    new NextResponse('rate_limited', { status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'no-store' } })

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
    const t0 = performance.now()
    const { slug: rawSlug } = await params
    // DB เก็บ slug เป็น NFC เสมอ (CHECK slug = NORMALIZE(slug, NFC)); ลิงก์ที่พิมพ์/คัดลอกจากบางระบบอาจเป็น NFD
    // ทำให้เป็น NFC ก่อนใช้ทั้งค้นหาและตรวจลายเซ็น (ลายเซ็นผูกกับสตริง slug)
    const slug = rawSlug.normalize('NFC')
    if (!SLUG.test(slug)) return new NextResponse('bad slug', { status: 400 })

    let sp = req.nextUrl.searchParams
    // ลิงก์สั้น (?c=): รูปพรีวิวของลิงก์ที่แชร์ — ตัวเลือกทั้งหมดมาจาก DB
    const code = sp.get('c')
    let linkSig: string | null = null
    if (code) {
        // นับโควตาก่อนค้น DB กันการยิงสุ่มโค้ด (คำขอ ?c= เป็น og เสมอ จึงไม่นับซ้ำด้านล่าง)
        const wait = await rateHit('og')
        if (wait) return limited(wait)
        const link = await resolveShareLink(code, slug)
        if (!link) return new NextResponse('link_not_found', { status: 404 })
        sp = new URLSearchParams(link.query)
        linkSig = link.sig
    }
    let opts = parseOptions(sp)
    const isOg = !!code || opts.kind === 'og'
    if (isOg) opts = ogOptions(opts)
    // ฟีเจอร์ Plus (พื้นหลังสีเอง / layout พิเศษ / หลายช่วง / 2×)
    // • รูปพรีวิวลิงก์ (og): crawler ไม่ล็อกอิน จึงเช็กจากลายเซ็นที่เซิร์ฟเวอร์ออกให้ผู้มีสิทธิ์ตอนสร้างลิงก์ — ไม่มีลายเซ็น = ลดเหลือแบบฟรี (ไม่ให้รูปพรีวิวพัง)
    // • ดาวน์โหลด/พรีวิวในแอป: เช็กสิทธิ์สดจากผู้ใช้ที่ล็อกอิน — ไม่มีสิทธิ์ = 403
    const hd = !isOg && sp.get('hd') === '1'
    const use = plusUsed(opts)
    if (isOg) {
        if (anyPlus(use) && !verifyCard(slug, opts, linkSig ?? sp.get('sig'))) opts = stripPlus(opts)
    } else if (anyPlus(use) || hd) {
        const ent = await getShareEntitlements()
        if ((use.customBg && !ent.customBg) || (use.layouts && !ent.layouts) || (use.multi && !ent.multi) || (hd && !ent.hd)) {
            return new NextResponse('plus_required', { status: 403 })
        }
    }
    const usesPlus = anyPlus(plusUsed(opts)) || hd

    // กัน spam: ตรวจก่อนเรนเดอร์ (satori กิน CPU) — หลังเช็กสิทธิ์ เพื่อไม่ให้คำขอที่ถูกปฏิเสธมากินโควตา
    const scope: LimitScope = isOg ? 'og' : hd ? 'hd' : sp.get('dl') === '1' ? 'download' : 'preview'
    const t1 = performance.now()
    const wait = code ? null : await rateHit(scope)
    const t2 = performance.now()
    if (wait) return limited(wait)

    let r: Awaited<ReturnType<typeof renderArticleCard>>
    try {
        r = await renderArticleCard(slug, opts, { scale: hd ? 2 : 1, ...(scope === 'preview' && sp.get('pv') === '1' ? { preview: true } : {}) })
        // รูปพรีวิว (กว้าง 1200×630) เล็กเกินสำหรับ Paper/Chat/Polaroid กับข้อความยาว → ถอยไปใช้ layout quote แทนการไม่มีรูป
        if (isOg && 'error' in r && r.error === 'too_long' && opts.layout !== 'quote') r = await renderArticleCard(slug, { ...opts, layout: 'quote' })
    } catch (err) {
        // เรนเดอร์ล้ม (satori/ฟอนต์/DB) → ตอบ 500 แบบควบคุมได้ ไม่เผยรายละเอียด และไม่ให้ CDN แคชความล้มเหลว
        console.error('[article-card] render failed', slug, err)
        return new NextResponse('render_failed', { status: 500, headers: { 'Cache-Control': 'no-store' } })
    }
    if (TIMING) {
        const t3 = performance.now()
        console.log(`[card-timing] pre-rate ${Math.round(t1 - t0)}ms (link/plus) · rateHit ${Math.round(t2 - t1)}ms · renderArticleCard ${Math.round(t3 - t2)}ms · total-before-raster ${Math.round(t3 - t0)}ms`)
    }
    if (TIMING && !('error' in r)) {
        // ImageResponse วาดตอนอ่าน body: อ่านสำเนาหนึ่งชุดเพื่อวัดเวลาแรสเตอร์จริง + ขนาดไฟล์ (เฉพาะตอนเปิด SHARE_TIMING)
        const t4 = performance.now()
        const bytes = (await r.res.clone().arrayBuffer()).byteLength
        console.log(`[card-timing] raster+encode ${Math.round(performance.now() - t4)}ms · png ${(bytes / 1024).toFixed(0)}KB`)
    }
    if ('error' in r) return new NextResponse(r.error, { status: ERR[r.error] ?? 500 })

    // ผลลัพธ์ขึ้นกับสิทธิ์ผู้ใช้ → ห้ามแคชร่วม
    if (isOg && process.env.NODE_ENV === 'production') {
        // crawler ยิงถี่ → แคชนาน (เวอร์ชันการ์ด &v= ล้างแคชเมื่อดีไซน์เปลี่ยน; แก้ข้อความ = 409 ผ่าน h)
        r.res.headers.set('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400')
    } else if (usesPlus) r.res.headers.set('Cache-Control', 'private, no-store')
    if (sp.get('dl') === '1') {
        const safe = slug.replace(/[^\w\u0E00-\u0E7F-]+/g, '-').slice(0, 60) || 'story'
        const file = `logify-${safe}-${opts.kind}${hd ? '@2x' : ''}.png`
        // filename= ต้องเป็น ASCII (ตัวสำรอง); filename*= (RFC 5987) ให้เบราว์เซอร์ตั้งชื่อไฟล์ไทยได้ถูกต้อง
        const ascii = file.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_')
        r.res.headers.set('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file)}`)
    }
    return r.res
}