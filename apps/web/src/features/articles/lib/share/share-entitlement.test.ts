import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const caps = vi.hoisted(() => vi.fn())
vi.mock('@/lib/entitlements', () => ({ getCapabilities: caps }))

import { NO_PLUS, canUseCustomBg, getShareEntitlements } from './share-entitlement'

const saved = { ...process.env }
const allFalse = { 'share.custom_bg': false, 'share.noncontiguous': false, 'share.layouts': false, 'share.hd': false, 'share.presets': false }
beforeEach(() => {
  caps.mockReset().mockResolvedValue(allFalse)
  delete process.env.SHARE_PLUS_OPEN
  delete process.env.SHARE_CUSTOM_BG_OPEN
})
afterEach(() => {
  process.env = { ...saved }
})

describe('getShareEntitlements', () => {
  it('IT-SEN-01: asks for exactly the five share.* keys', async () => {
    await getShareEntitlements()
    expect(caps).toHaveBeenCalledWith(['share.custom_bg', 'share.noncontiguous', 'share.layouts', 'share.hd', 'share.presets'])
  })

  it('IT-SEN-02: maps capability keys to short names', async () => {
    caps.mockResolvedValue({ ...allFalse, 'share.noncontiguous': true, 'share.hd': true })
    expect(await getShareEntitlements()).toEqual({ customBg: false, multi: true, layouts: false, hd: true, presets: false })
  })

  it('IT-SEN-03: free user (all false) equals NO_PLUS', async () => {
    expect(await getShareEntitlements()).toEqual(NO_PLUS)
  })

  it.each(['SHARE_PLUS_OPEN', 'SHARE_CUSTOM_BG_OPEN'])('IT-SEN-04: %s=1 opens everything without hitting the DB', async (k) => {
    process.env[k] = '1'
    expect(await getShareEntitlements()).toEqual({ customBg: true, multi: true, layouts: true, hd: true, presets: true })
    expect(caps).not.toHaveBeenCalled()
  })

  it.each(['0', 'true', 'yes', ''])('IT-SEN-05: SHARE_PLUS_OPEN=%j does NOT open (only "1")', async (v) => {
    process.env.SHARE_PLUS_OPEN = v
    expect(await getShareEntitlements()).toEqual(NO_PLUS)
  })

  it('IT-SEN-06: flag is read at call time (not frozen at import)', async () => {
    expect(await getShareEntitlements()).toEqual(NO_PLUS)
    process.env.SHARE_PLUS_OPEN = '1'
    expect((await getShareEntitlements()).hd).toBe(true)
  })

  it('IT-SEN-07: NO_PLUS is all false', () => {
    expect(Object.values(NO_PLUS).every((v) => v === false)).toBe(true)
  })

  // F-NEW-20 (P1): SHARE_PLUS_OPEN เปิดฟีเจอร์เสียเงินทั้งหมดแม้ NODE_ENV=production — ตั้งพลาดบน Vercel = Plus ฟรีทั้งเว็บ และ server action ฝั่ง share ใช้ตัวนี้ตัดสินลายเซ็น
  it.todo('SEC-SEN-08: SHARE_PLUS_OPEN is ignored when NODE_ENV=production (needs product decision)')
})

describe('canUseCustomBg', () => {
  it('IT-SEN-10: reflects customBg only', async () => {
    caps.mockResolvedValue({ ...allFalse, 'share.hd': true })
    expect(await canUseCustomBg()).toBe(false)
    caps.mockResolvedValue({ ...allFalse, 'share.custom_bg': true })
    expect(await canUseCustomBg()).toBe(true)
  })
})
