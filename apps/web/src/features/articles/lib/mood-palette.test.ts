// apps/web/src/features/articles/lib/mood-palette.test.ts  ·  UT-MPAL-01..07 (P2)
import { describe, it, expect } from 'vitest'
import { moodPalette } from './mood-palette'
import { COLOR_TOKENS, PALETTE } from '@/lib/palette'

const WHEEL = ['wine', 'accent', 'olive', 'teal', 'indigo', 'plum'] // ต้องตรง WHEEL ใน mood-palette.ts

describe('moodPalette', () => {
  it('1 mood → [m, สีถัดไป, สีก่อนหน้า] (analogous)', () => {
    expect(moodPalette(['wine'])).toEqual({ tokens: ['wine', 'accent', 'plum'], real: 1 })
    expect(moodPalette(['teal'])).toEqual({ tokens: ['teal', 'indigo', 'olive'], real: 1 })
  })
  it('2 moods → เติมเพื่อนบ้านของตัวที่สองที่ไม่ซ้ำ', () => {
    expect(moodPalette(['wine', 'accent'])).toEqual({ tokens: ['wine', 'accent', 'olive'], real: 2 })
  })
  it('3+ moods → ใช้ 3 ตัวแรกตามจริง', () => {
    expect(moodPalette(['wine', 'accent', 'olive', 'teal'])).toEqual({ tokens: ['wine', 'accent', 'olive'], real: 3 })
  })
  it('ว่าง/token ไม่รู้จัก → ใช้ fallback accent, real = 1', () => {
    expect(moodPalette([])).toEqual({ tokens: ['accent', 'olive', 'wine'], real: 1 })
    expect(moodPalette(['nope'])).toEqual({ tokens: ['accent', 'olive', 'wine'], real: 1 })
  })
  it('fallback ที่กำหนดเองใช้ได้; ที่ไม่รู้จักถอยเป็น accent', () => {
    expect(moodPalette([], 'indigo').tokens).toEqual(['indigo', 'plum', 'teal'])
    expect(moodPalette([], 'zzz').tokens[0]).toBe('accent')
  })
  it('token ที่ไม่รู้จักปนกับของจริง → ข้ามตัวที่ไม่รู้จัก', () => {
    expect(moodPalette(['nope', 'olive']).tokens[0]).toBe('olive')
  })

  it('ทุกชุดอินพุต (ยาว 0–3 จาก WHEEL ∪ unknown) ได้ 3 สีไม่ซ้ำและอยู่ใน WHEEL', () => {
    const pool = [...WHEEL, 'x']
    const inputs: string[][] = [[]]
    for (const a of pool) { inputs.push([a]); for (const b of pool) { inputs.push([a, b]); for (const c of pool) inputs.push([a, b, c]) } }
    for (const inp of inputs) {
      const { tokens, real } = moodPalette(inp)
      expect(tokens).toHaveLength(3)
      expect(new Set(tokens).size).toBe(3)
      for (const t of tokens) expect(WHEEL).toContain(t)
      expect(real).toBeGreaterThanOrEqual(1)
      expect(real).toBeLessThanOrEqual(3)
    }
  })

  // F-NEW-32
  it.fails('real นับเฉพาะสีที่ไม่ซ้ำ: [wine, wine] → 1 (ปัจจุบันได้ 2)', () => {
    expect(moodPalette(['wine', 'wine']).real).toBe(1)
  })
})

describe('moodPalette ↔ lib/palette.ts (parity)', () => {
  it('WHEEL เป็นเซ็ตเดียวกับ COLOR_TOKENS', () => {
    expect([...WHEEL].sort()).toEqual([...COLOR_TOKENS].sort())
  })
  it('WHEEL เรียงตาม hue วนรอบ (เพื่อนบ้านบนวงสี = เพื่อนบ้านตามเฉดจริง)', () => {
    const hues = WHEEL.map((t) => PALETTE[t as keyof typeof PALETTE].hue)
    let descents = 0
    for (let i = 0; i < hues.length; i++) if (hues[(i + 1) % hues.length] < hues[i]) descents++
    expect(descents).toBe(1) // ลำดับเพิ่มขึ้นวนครบรอบพอดี 1 ครั้ง
  })
})
