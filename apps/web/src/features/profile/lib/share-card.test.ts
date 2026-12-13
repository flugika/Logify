import { describe, expect, it, vi } from 'vitest'

// เทสต์เฉพาะส่วนบริสุทธิ์ที่ route ใช้ตรวจ ?kind= — ตัว renderShareCard (satori/ImageResponse) ต้องใช้เทสต์ภาพ/E2E
vi.mock('next/og', () => ({ ImageResponse: class {} }))
vi.mock('@/features/articles/lib/queries', () => ({ countArticlesByUser: vi.fn() }))
vi.mock('@/lib/data', () => ({ getUser: vi.fn(), getArticlesByUser: vi.fn(), getCategories: vi.fn(), getMoods: vi.fn() }))
vi.mock('@/features/profile/lib/stats', () => ({ computeProfileStats: vi.fn() }))
vi.mock('@/lib/i18n/t', () => ({ getT: vi.fn() }))
vi.mock('@/lib/palette', () => ({ PALETTE: { accent: { hue: 0, dark: '1,2,3' } } }))

import { CARD_KINDS, isCardKind } from './share-card'

describe('CARD_KINDS / isCardKind', () => {
  it('UT-SC-01: supported kinds', () => {
    expect([...CARD_KINDS]).toEqual(['og', 'square', 'p45', 'p34', 'story', 'l43'])
  })
  it.each(CARD_KINDS)('UT-SC-02: %s is accepted', (k) => expect(isCardKind(k)).toBe(true))
  it.each([[null], [''], ['OG'], ['square '], ['huge'], ['__proto__'], ['constructor'], ['toString'], ['../og']])('SEC-SC-03: %j is rejected (query param whitelist)', (v) => {
    expect(isCardKind(v as string | null)).toBe(false)
  })
})
