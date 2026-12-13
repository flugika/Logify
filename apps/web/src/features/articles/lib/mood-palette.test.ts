// apps/web/src/features/articles/lib/mood-palette.test.ts  ·  UT-MPAL-01..07 (P2)
import { describe, it, expect } from 'vitest'
import { moodPalette } from './mood-palette'
import { COLOR_TOKENS, PALETTE } from '@/lib/palette'

const WHEEL = ['wine', 'accent', 'olive', 'teal', 'indigo', 'plum'] // ต้องตรง WHEEL ใน mood-palette.ts

describe('moodPalette', () => {
  it('1 mood -> [m, next hue, previous hue] (analogous)', () => {
    expect(moodPalette(['wine'])).toEqual({ tokens: ['wine', 'accent', 'plum'], real: 1 })
    expect(moodPalette(['teal'])).toEqual({ tokens: ['teal', 'indigo', 'olive'], real: 1 })
  })
  it('2 moods -> adds a neighbour of the second mood that is not already used', () => {
    expect(moodPalette(['wine', 'accent'])).toEqual({ tokens: ['wine', 'accent', 'olive'], real: 2 })
  })
  it('3+ moods -> uses the first 3 as given', () => {
    expect(moodPalette(['wine', 'accent', 'olive', 'teal'])).toEqual({ tokens: ['wine', 'accent', 'olive'], real: 3 })
  })
  it('empty or unknown tokens -> fallback accent, real = 1', () => {
    expect(moodPalette([])).toEqual({ tokens: ['accent', 'olive', 'wine'], real: 1 })
    expect(moodPalette(['nope'])).toEqual({ tokens: ['accent', 'olive', 'wine'], real: 1 })
  })
  it('a custom fallback works; an unknown one falls back to accent', () => {
    expect(moodPalette([], 'indigo').tokens).toEqual(['indigo', 'plum', 'teal'])
    expect(moodPalette([], 'zzz').tokens[0]).toBe('accent')
  })
  it('unknown tokens mixed with real ones are skipped', () => {
    expect(moodPalette(['nope', 'olive']).tokens[0]).toBe('olive')
  })

  it('every input (0-3 tokens from WHEEL plus an unknown one) gives 3 distinct colours inside WHEEL', () => {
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
  it('real counts distinct colours only: [wine, wine] -> 1', () => {
    expect(moodPalette(['wine', 'wine']).real).toBe(1)
  })
})

describe('moodPalette ↔ lib/palette.ts (parity)', () => {
  it('WHEEL is the same set as COLOR_TOKENS', () => {
    expect([...WHEEL].sort()).toEqual([...COLOR_TOKENS].sort())
  })
  it('WHEEL is ordered by hue around the circle (wheel neighbours = real hue neighbours)', () => {
    const hues = WHEEL.map((t) => PALETTE[t as keyof typeof PALETTE].hue)
    let descents = 0
    for (let i = 0; i < hues.length; i++) if (hues[(i + 1) % hues.length] < hues[i]) descents++
    expect(descents).toBe(1) // ลำดับเพิ่มขึ้นวนครบรอบพอดี 1 ครั้ง
  })
})
