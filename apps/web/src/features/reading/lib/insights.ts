import type { AffinityRow } from '../types'

export const pct = (x: number) => Math.round(x * 100)

export const nameOf = (r: AffinityRow, locale: string) => (locale === 'th' ? r.name_th : r.name_en)

export const topBy = (rows: AffinityRow[], key: 'long' | 'recent', n: number) =>
  [...rows].filter((r) => r[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, n)

/**
 * อะไร "กำลังเพิ่ม/ลด" เทียบกับภาพรวม
 * - ต้องมีมวลช่วงนี้พอ (กันกรณีไม่ได้อ่านมานาน: recent = 0 ทั้งหมดจะกลายเป็น "ลดลงหมด")
 * - ต้องต่างกันอย่างน้อย minDelta (8 จุดเปอร์เซ็นต์) กันการแกว่งเล็กน้อย
 */
export function shifts(
  rows: AffinityRow[],
  massRecent: number,
  { minDelta = 0.08, minRecentMass = 2, n = 3 }: { minDelta?: number; minRecentMass?: number; n?: number } = {},
) {
  if (!(massRecent >= minRecentMass)) return { rising: [] as AffinityRow[], fading: [] as AffinityRow[] }
  const EPS = 1e-9 // ความต่างพอดี 8 จุด (0.58 - 0.5) ต้องนับ: กัน float noise
  const d = (r: AffinityRow) => r.recent - r.long
  return {
    rising: rows.filter((r) => d(r) >= minDelta - EPS).sort((a, b) => d(b) - d(a)).slice(0, n),
    fading: rows.filter((r) => -d(r) >= minDelta - EPS).sort((a, b) => d(a) - d(b)).slice(0, n),
  }
}
