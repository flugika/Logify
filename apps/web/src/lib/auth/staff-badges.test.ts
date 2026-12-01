import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
const m = vi.hoisted(() => ({ rpc: vi.fn(), createClient: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: m.createClient }))

import { getStaffBadges } from './staff-badges'

const byName = (map: Record<string, unknown>) =>
  m.rpc.mockImplementation(async (name: string) => (name in map ? map[name] : { data: null, error: null }))

beforeEach(() => {
  m.rpc.mockReset()
  m.createClient.mockReset().mockImplementation(async () => ({ rpc: m.rpc }))
})

describe('getStaffBadges', () => {
  it('IT-SB-01: asks both counters (in parallel) and maps them to nav ids', async () => {
    byName({ admin_reports_open_count: { data: 7 }, admin_support_counts: { data: { new: 3 } } })
    expect(await getStaffBadges()).toEqual({ reports: 7, support: 3 })
    expect(m.rpc).toHaveBeenCalledWith('admin_reports_open_count')
    expect(m.rpc).toHaveBeenCalledWith('admin_support_counts')
  })
  it('IT-SB-02: reports must be a number; anything else → 0', async () => {
    for (const data of ['7', null, undefined, {}, true]) {
      byName({ admin_reports_open_count: { data } })
      expect((await getStaffBadges()).reports, String(data)).toBe(0)
    }
  })
  it('IT-SB-03: support missing/null → 0; numeric string is coerced', async () => {
    byName({ admin_support_counts: { data: null } })
    expect((await getStaffBadges()).support).toBe(0)
    byName({ admin_support_counts: { data: {} } })
    expect((await getStaffBadges()).support).toBe(0)
    byName({ admin_support_counts: { data: { new: '5' } } })
    expect((await getStaffBadges()).support).toBe(5)
  })
  it('IT-SB-04: RPC errors (non-staff → permission denied) yield zero counts, never throw', async () => {
    byName({ admin_reports_open_count: { data: null, error: { message: 'denied' } }, admin_support_counts: { data: null, error: { message: 'denied' } } })
    expect(await getStaffBadges()).toEqual({ reports: 0, support: 0 })
  })
  it('IT-SB-05: rpc rejection / createClient failure never throws the page', async () => {
    m.rpc.mockRejectedValue(new Error('net'))
    await expect(getStaffBadges()).resolves.toBeDefined()
    m.createClient.mockRejectedValue(new Error('cookies'))
    await expect(getStaffBadges()).resolves.toBeDefined()
  })
  // F-NEW-26 (P3): คอมเมนต์ในโค้ดบอก "ล้มเหลว = 0" แต่เมื่อ throw คืน {} → badges.reports เป็น undefined (type บอก number)
  it.fails('IT-SB-06: on thrown failure known keys are 0, not undefined', async () => {
    m.createClient.mockRejectedValue(new Error('cookies'))
    expect(await getStaffBadges()).toEqual({ reports: 0, support: 0 })
  })
  // F-NEW-27 (P3): Number('abc') = NaN ไม่ถูกกัน (reports กันด้วย typeof แต่ support ไม่)
  it.fails('IT-SB-07: support count is always finite', async () => {
    byName({ admin_support_counts: { data: { new: 'abc' } } })
    expect(Number.isFinite((await getStaffBadges()).support)).toBe(true)
  })
})
