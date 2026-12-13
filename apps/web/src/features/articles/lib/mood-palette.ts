import { ColorToken } from "@/lib/palette"

// เรียงตามวงสี (hue) เพื่อหา "สีข้างเคียง" (analogous) ที่เข้ากันเสมอ
const WHEEL = ['wine', 'accent', 'olive', 'teal', 'indigo', 'plum'] as const
type T = (typeof WHEEL)[number]

const idx = (t: string) => WHEEL.indexOf(t as T)
const at = (i: number) => WHEEL[(i + WHEEL.length) % WHEEL.length]

/**
 * อารมณ์มีอย่างน้อย 1 ตัว: เติมสีที่ขาดด้วยเพื่อนบ้านบนวงสี
 *  1 mood  → [m, สีถัดไป, สีก่อนหน้า]     (ชุด analogous 3 สี ไม่ชนกัน)
 *  2 moods → [m1, m2, เพื่อนบ้านที่ไม่ซ้ำ]
 *  3+      → ใช้ 3 อารมณ์แรกตามจริง
 * คืน real = จำนวนสีที่มาจาก mood จริง (ไว้ลดความเข้มของสีที่สังเคราะห์)
 */
export function moodPalette(tokens: string[], fallback: string = 'accent') {
  const real = tokens.filter((t) => idx(t) >= 0)
  const base = real[0] ?? (idx(fallback) >= 0 ? fallback : 'accent')
  const out: string[] = [base]
  for (const t of real.slice(1, 3)) if (!out.includes(t)) out.push(t)

  const pool = (t: string) => [at(idx(t) + 1), at(idx(t) - 1)]
  for (const src of out.length === 1 ? [base, base] : [out[out.length - 1], base]) {
    if (out.length >= 3) break
    const next = pool(src).find((c) => !out.includes(c))
    if (next) out.push(next)
  }
  while (out.length < 3) out.push(base)
  return { tokens: out as [ColorToken, ColorToken, ColorToken], real: Math.min(new Set(real).size, 3) || 1 }
}
