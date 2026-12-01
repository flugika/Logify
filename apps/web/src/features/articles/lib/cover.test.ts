// apps/web/src/features/articles/lib/cover.test.ts  ·  UT-COVER-01..04 (P2)
import { describe, it, expect } from 'vitest'
import { COVER_RATIO, COVER_OUT_W, COVER_HERO_CLASS, COVER_VIEWS, COVER_PROFILE_CLASS, heroRatio } from './cover'

describe('heroRatio', () => {
  it('จอ 1920×1080 ถูกจำกัดด้วย 60vh → ≈ 2.963', () => {
    expect(heroRatio(1920, 1080)).toBeCloseTo(1920 / 648, 5)
  })
  it('มือถือแนวตั้ง 390×844 ใช้ 16:9 เต็มความกว้าง', () => {
    expect(heroRatio(390, 844)).toBeCloseTo(16 / 9, 5)
  })
  it('ไม่เคยแคบกว่า 16:9 (ปกไม่สูงเกินสัดส่วน)', () => {
    for (const { w, h } of COVER_VIEWS) expect(heroRatio(w, h)).toBeGreaterThanOrEqual(COVER_RATIO - 1e-9)
  })
})

describe('ค่าคงที่ของปก', () => {
  it('COVER_HERO_CLASS ตรงกับ COVER_RATIO (parity)', () => {
    const vw = Number(/min\(([\d.]+)vw/.exec(COVER_HERO_CLASS)?.[1])
    expect(vw).toBeCloseTo(100 / COVER_RATIO, 5)
    expect(COVER_HERO_CLASS).toMatch(/60vh/)
  })
  it('COVER_VIEWS: key ไม่ซ้ำ และครบ 3 อุปกรณ์', () => {
    expect(COVER_VIEWS.map((v) => v.key)).toEqual(['mobile', 'tablet', 'desktop'])
  })
  it('COVER_OUT_W = 1600', () => expect(COVER_OUT_W).toBe(1600))
  it('lock: ปกหน้าโปรไฟล์เป็น 4:1 (ต้องตรงกับ COVER_VIEWS ใน profile-image.ts — F-NEW-28)', () => {
    expect(COVER_PROFILE_CLASS).toMatch(/aspect-\[4\/1\]/)
  })
})
