import { Reveal } from './Reveal'
import { StoryTile, type TileVariant } from './ArticleCard'
import type { Taxonomy } from '@/lib/data'
import type { Locale } from '@/lib/i18n'
import type { T } from '@/lib/i18n/t'
import { Article } from '../types'

/**
 * จังหวะกริด: แถว 3 ใบ สลับแถว 2 ใบ (ใหญ่/เล็กสลับซ้ายขวาทุก 2 แถว)
 * วางแผนขนาดแถวล่วงหน้า (lookahead) เพื่อไม่ให้เหลือ "ใบเดียวโดดๆ" ท้ายกริด
 *   - เหลือ 1 ใบหลังแถวนี้  → ปรับแถวนี้ให้เหลือ 2 ใบท้าย (3→2, 2→3)
 *   - ผลคือทุกแถวเต็มความกว้าง ไม่มีช่องว่าง ยกเว้นทั้งกริดมีเรื่องเดียว
 */
type Row = { kind: 'trio' | 'duo' | 'solo'; items: Article[]; flip: boolean }

export function toRows(list: Article[]): Row[] {
  const rows: Row[] = []
  let i = 0
  let n = 0
  while (i < list.length) {
    const left = list.length - i
    let take = n % 2 === 0 ? 3 : 2
    if (left <= take) take = left
    else if (left - take === 1) take = take === 3 ? 2 : 3
    const items = list.slice(i, i + take)
    const kind: Row['kind'] = take === 1 ? 'solo' : take === 3 ? 'trio' : 'duo'
    rows.push({ kind, items, flip: Math.floor(n / 2) % 2 === 1 })
    i += take
    n++
  }
  return rows
}

// class ต้องเขียนเต็มเพื่อให้ Tailwind เก็บไปใช้
const SPAN_TRIO = 'lg:col-span-4'
const SPAN_BIG = 'lg:col-span-7'
const SPAN_SMALL = 'lg:col-span-5'
// มือถือ 1 คอลัมน์ / sm 2 คอลัมน์ / lg 12 คอลัมน์
const ROW =
  'grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-12 lg:gap-x-8'

export function StoryGrid({ list, locale, t, categories, moods }: {
  list: Article[]; locale: Locale; t: T; categories: Taxonomy[]; moods: Taxonomy[]
}) {
  const common = { locale, t, categories, moods }
  return (
    <div className="spot space-y-10 sm:space-y-14 lg:space-y-16">
      {toRows(list).map((r, ri) => (
        <div key={ri} className={ROW}>
          {r.items.map((a, ci) => {
            let span: string
            let variant: TileVariant
            if (r.kind === 'trio') {
              // sm: ใบที่ 3 ขยายเต็มแถวเพื่อไม่ให้เหลือช่องว่างข้างๆ
              // ใบที่ 3 ที่ sm กว้างเต็มแถว → ใช้ปก 16:9 (ที่ lg กลับเป็น 4:5 เท่าใบอื่น)
              const third = ci === 2
              span = third ? `sm:col-span-2 ${SPAN_TRIO}` : SPAN_TRIO
              variant = third ? 'portrait-banner' : 'portrait'
            } else if (r.kind === 'duo') {
              const big = r.flip ? ci === 1 : ci === 0
              span = big ? SPAN_BIG : SPAN_SMALL
              variant = big ? 'wide' : 'fill'
            } else {
              span = 'col-span-full'
              variant = 'wide'
            }
            return (
              <Reveal key={a.id} index={ci} className={`h-full min-w-0 ${span}`}>
                <StoryTile a={a} variant={variant} {...common} />
              </Reveal>
            )
          })}
        </div>
      ))}
    </div>
  )
}