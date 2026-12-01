import { beforeEach, describe, expect, it, vi } from 'vitest'

const ent = vi.hoisted(() => vi.fn())
const href = vi.hoisted(() => vi.fn())
vi.mock('@/lib/entitlements', () => ({ getEntitlements: ent }))
vi.mock('./upgrade', () => ({ getUpgradeHref: href }))

import { getPlusOffer } from './offer'

beforeEach(() => {
  ent.mockReset()
  href.mockReset().mockResolvedValue('/th/plus')
})

describe('getPlusOffer', () => {
  it.each([['free'], ['guest']])('UT-OFR-01: %s plan gets the upgrade link', async (plan) => {
    ent.mockResolvedValue({ plan, features: {} })
    expect(await getPlusOffer('th')).toBe('/th/plus')
    expect(href).toHaveBeenCalledWith('th')
  })

  it.each([['creator_plus'], ['staff']])('UT-OFR-02: %s plan gets null and never queries plans', async (plan) => {
    ent.mockResolvedValue({ plan, features: {} })
    expect(await getPlusOffer('en')).toBeNull()
    expect(href).not.toHaveBeenCalled()
  })

  it('UT-OFR-03: nothing on sale → null', async () => {
    ent.mockResolvedValue({ plan: 'free', features: {} })
    href.mockResolvedValue(null)
    expect(await getPlusOffer('th')).toBeNull()
  })

  // plan ที่ไม่รู้จัก (เช่นเพิ่ม plan ใหม่ใน DB) ถือว่า "เป็นสมาชิก" → ไม่โชว์ปุ่ม
  it('UT-OFR-04: unknown plan name is treated as paid (no offer)', async () => {
    ent.mockResolvedValue({ plan: 'something_new', features: {} })
    expect(await getPlusOffer('th')).toBeNull()
  })
})
