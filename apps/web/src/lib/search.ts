// ชุดเครื่องมือค้นหากลาง: ใช้ได้ทั้ง server และ client (ไฟล์นี้ไม่มี hook)
// วาง fuzzy.ts และ use-fuzzy.ts ไว้โฟลเดอร์เดียวกันนี้ (lib/search/)
import { createFuzzy, type FuzzyKey, type FuzzyOptions } from './fuzzy'

export { createFuzzy, normalize, scoreText, toGetter } from './fuzzy'
export type { FuzzyKey, FuzzyOptions, Fuzzy } from './fuzzy'

const graphemes = new Intl.Segmenter('th', { granularity: 'grapheme' })

/** อ่านคำค้นจาก searchParams อย่างปลอดภัย: ตัดช่องว่างซ้ำ และจำกัดความยาวโดยไม่ตัดกลางอักขระ */
export function readQuery(raw: string | string[] | undefined, max = 80): string {
  const v = Array.isArray(raw) ? raw[0] : raw
  const s = (v ?? '').trim().replace(/\s+/g, ' ')
  if (s.length <= max) return s
  let out = ''
  for (const { segment } of graphemes.segment(s)) {
    if (out.length + segment.length > max) break
    out += segment
  }
  return out.trimEnd()
}

/** สร้างลิงก์ + query string: ข้ามค่า null / undefined / '' ให้เอง */
export function buildHref(base: string, params: Record<string, string | number | null | undefined>): string {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== '') qs.set(k, String(v))
  }
  const s = qs.toString()
  if (!s) return base
  return `${base}${base.includes('?') ? '&' : '?'}${s}`
}

/**
 * ค้นรายการใดก็ได้ด้วย fuzzy: คำค้นว่าง = คืนรายการเดิม
 *   const found = searchItems(users, q, [{ get: (u) => u.pen_name }, { get: (u) => u.username, weight: 0.8 }])
 * (ฝั่ง client ที่ต้องการค้นสดตามการพิมพ์ ใช้ useFuzzy จาก './use-fuzzy' แทน)
 */
export function searchItems<T>(
  items: readonly T[],
  query: string,
  keys: readonly FuzzyKey<T>[],
  opts?: FuzzyOptions,
): T[] {
  return query ? createFuzzy(items, keys, opts).search(query) : [...items]
}
