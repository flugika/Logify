// UT-FIT-20: วัดความสูงข้อความไทยที่ satori เรนเดอร์จริง เทียบกับค่าประมาณของ share-fit (CHAR = 0.54)
// ครั้งแรกต้องต่อเน็ต (โหลดฟอนต์จาก Google) ถ้าไม่มีไฟล์ใน src/assets/fonts
//
// สองโหมดต่อการ์ด:
//   short = ข้อความสั้น (ซ้ำ 1 ครั้ง)
//   max   = ข้อความยาวสุดที่ planFit ยังคืนค่า (ทดสอบความแม่นของ estimate ใกล้ขอบจริง)
// ไม่มี test.skip: ถ้า planFit คืน null ในเคสที่ควรพอดี = fail
import { test, expect } from '@playwright/test'
import { createElement as el } from 'react'
import satori from 'satori'
import { planFit, totalHeight, geometry, type SizeKind } from '../src/features/articles/lib/share/share-fit'
import { loadFonts } from '../src/lib/og/fonts'

const TEXT = 'เช้าวันนั้นฝนตกหนักกว่าทุกวัน ฉันนั่งอยู่ริมหน้าต่างและคิดถึงบ้านหลังเก่าที่เคยมีเสียงหัวเราะของทุกคน ความทรงจำเหล่านั้นยังคงชัดเจนแม้เวลาจะผ่านไปนานแล้วก็ตาม '
const MAX_REPEAT = 60 // กันลูปไม่รู้จบ
const TOLERANCE = 2 // px: เผื่อเศษทศนิยมของ satori กับค่าประมาณ

const seg = new Intl.Segmenter('th', { granularity: 'word' })
// ตัดคำแบบเดียวกับ words() ใน article-card.tsx
const words = (t: string) => {
    const out: string[] = []
    for (const x of seg.segment(t)) {
        if (!x.isWordLike && /^\s+$/.test(x.segment) && out.length) out[out.length - 1] += x.segment
        else out.push(x.segment)
    }
    return out
}

const textOf = (repeat: number) => TEXT.repeat(repeat).trim()
const unitsOf = (repeat: number) => {
    const len = textOf(repeat).length
    return [{ kind: 'paragraph', n: len, ln: [len] }] as never
}

/** จำนวนซ้ำมากสุดที่ planFit ยังคืนค่า (0 = แม้ x1 ก็ไม่พอดี) */
const maxFitRepeat = (kind: SizeKind) => {
    let repeat = 0
    while (repeat < MAX_REPEAT && planFit(unitsOf(repeat + 1), kind, 'paper')) repeat++
    return repeat
}

for (const family of ['Sans', 'Serif']) {
    for (const kind of ['square', 'story', 'og'] as SizeKind[]) {
        for (const mode of ['short', 'max'] as const) {
            test(`UT-FIT-20 ${family} ${kind} ${mode}: rendered Thai height stays inside the estimate`, async () => {
                const repeat = mode === 'short' ? 1 : maxFitRepeat(kind)
                expect(repeat, `${kind}: ต้องมีข้อความอย่างน้อย x1 ที่พอดีการ์ด`).toBeGreaterThan(0)
                expect(repeat, `${kind}: หาค่าสูงสุดไม่เจอภายใน ${MAX_REPEAT} รอบ`).toBeLessThan(MAX_REPEAT)

                const text = textOf(repeat)
                const units = unitsOf(repeat)
                const plan = planFit(units, kind, 'paper')
                expect(plan, `${kind} x${repeat} ต้องพอดีการ์ด`).not.toBeNull()

                const [sans, , , serif] = await loadFonts()
                const { textW, textH } = geometry(kind, 'paper')
                const svg = await satori(
                    el('div', { style: { display: 'flex', flexWrap: 'wrap', width: '100%', fontFamily: family } },
                        words(text).map((w, i) => el('div', { key: i, style: { display: 'flex', whiteSpace: 'pre', fontSize: plan!.fs, lineHeight: 1.75 } }, w))),
                    { width: textW, fonts: [{ name: 'Sans', data: sans, weight: 400 }, { name: 'Serif', data: serif, weight: 400 }] },
                )
                const height = Number(svg.match(/<svg[^>]*\sheight="([\d.]+)"/)![1])
                const estimate = totalHeight(units, plan!.fs, plan!.tier, kind, 'paper')
                console.log(`${family} ${kind} ${mode} x${repeat} (fs ${plan!.fs}, ${plan!.tier}): rendered ${Math.round(height)} / estimate ${Math.round(estimate)} / box ${Math.round(textH)}`)

                expect(height).toBeGreaterThan(0)
                expect(height).toBeLessThanOrEqual(textH) // ไม่ล้นกล่องข้อความ
                expect(height).toBeLessThanOrEqual(estimate + TOLERANCE) // ไม่เกินค่าประมาณ (ตรงตามชื่อเทสต์)
            })
        }
    }
}