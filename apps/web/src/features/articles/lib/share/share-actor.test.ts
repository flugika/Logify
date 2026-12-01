import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ uid: vi.fn(), rpc: vi.fn(), hdrs: new Headers() }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: m.uid }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: m.rpc }) }))
vi.mock('next/headers', () => ({ headers: async () => m.hdrs }))

import { LIMITS, actorKey, clientIp, rateHit } from './share-actor'

const saved = { ...process.env }
const setHeaders = (h: Record<string, string>) => { m.hdrs = new Headers(h) }
beforeEach(() => {
  m.uid.mockReset().mockResolvedValue(null)
  m.rpc.mockReset().mockResolvedValue({ data: 0, error: null })
  setHeaders({})
  process.env.SHARE_STATS_SALT = 'salt'
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  process.env = { ...saved }
  vi.unstubAllEnvs()
})

describe('clientIp', () => {
  it('SEC-ACT-01: prefers x-vercel-forwarded-for over x-real-ip over x-forwarded-for', () => {
    expect(clientIp(new Headers({ 'x-vercel-forwarded-for': '1.1.1.1', 'x-real-ip': '2.2.2.2', 'x-forwarded-for': '3.3.3.3' }))).toBe('1.1.1.1')
    expect(clientIp(new Headers({ 'x-real-ip': '2.2.2.2', 'x-forwarded-for': '3.3.3.3' }))).toBe('2.2.2.2')
  })
  it('SEC-ACT-02: x-forwarded-for uses the first hop and trims', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': ' 3.3.3.3 , 4.4.4.4' }))).toBe('3.3.3.3')
  })
  it('UT-ACT-03: no headers → empty string', () => {
    expect(clientIp(new Headers())).toBe('')
  })
})

describe('actorKey', () => {
  it('UT-ACT-10: logged-in user → u:<id> without reading headers', async () => {
    m.uid.mockResolvedValue('user-1')
    expect(await actorKey()).toBe('u:user-1')
  })

  it('SEC-ACT-11: guest → a:<32 hex>, raw IP never present', async () => {
    setHeaders({ 'x-real-ip': '203.0.113.9' })
    const k = await actorKey()
    expect(k).toMatch(/^a:[0-9a-f]{32}$/)
    expect(k).not.toContain('203.0.113.9')
  })

  it('SEC-ACT-12: same IP + different User-Agent → same actor (UA spoofing cannot mint identities)', async () => {
    setHeaders({ 'x-real-ip': '203.0.113.9', 'user-agent': 'A' })
    const a = await actorKey()
    setHeaders({ 'x-real-ip': '203.0.113.9', 'user-agent': 'B' })
    expect(await actorKey()).toBe(a)
  })

  it('UT-ACT-13: different IPs → different actors', async () => {
    setHeaders({ 'x-real-ip': '203.0.113.9' })
    const a = await actorKey()
    setHeaders({ 'x-real-ip': '203.0.113.10' })
    expect(await actorKey()).not.toBe(a)
  })

  it('SEC-ACT-14: salt changes the hash (no rainbow table of IPs)', async () => {
    setHeaders({ 'x-real-ip': '203.0.113.9' })
    const a = await actorKey()
    process.env.SHARE_STATS_SALT = 'other'
    expect(await actorKey()).not.toBe(a)
  })

  it('SEC-ACT-15: production without salt throws', async () => {
    delete process.env.SHARE_STATS_SALT
    vi.stubEnv('NODE_ENV', 'production')
    await expect(actorKey()).rejects.toThrow('SHARE_STATS_SALT is not set')
  })

  it('UT-ACT-16: non-production without salt uses dev salt', async () => {
    delete process.env.SHARE_STATS_SALT
    vi.stubEnv('NODE_ENV', 'test')
    await expect(actorKey()).resolves.toMatch(/^a:/)
  })

  // F-NEW-21 (P2): ไม่มี header IP เลย (เช่นรันนอก proxy / header ถูกลบ) → ผู้ใช้ไม่ล็อกอินทุกคนได้ actor เดียวกัน = แชร์โควตา rate limit และสถิติ "คนไม่ซ้ำ" ทั้งเว็บ
  it('SEC-ACT-17: (current behaviour) requests with no IP collapse to a single guest actor', async () => {
    const a = await actorKey()
    setHeaders({ 'user-agent': 'whatever' })
    expect(await actorKey()).toBe(a)
  })
})

describe('LIMITS', () => {
  it('UT-ACT-20: scopes and values match the documented policy', () => {
    expect(LIMITS).toEqual({
      preview: [60, 60], download: [12, 60], hd: [5, 60], og: [120, 60], link: [12, 60], track: [40, 60], view: [30, 60], preset: [10, 60],
    })
  })
  it('UT-ACT-21: HD is stricter than normal download', () => {
    expect(LIMITS.hd[0]).toBeLessThan(LIMITS.download[0])
  })
})

describe('rateHit', () => {
  it('IT-ACT-30: calls share_rate_hit with scope-prefixed key, limit and window', async () => {
    await rateHit('download', 'u:1')
    expect(m.rpc).toHaveBeenCalledWith('share_rate_hit', { p_key: 'download:u:1', p_limit: 12, p_window: 60 })
  })

  it('IT-ACT-31: without actor uses actorKey()', async () => {
    m.uid.mockResolvedValue('abc')
    await rateHit('link')
    expect(m.rpc).toHaveBeenCalledWith('share_rate_hit', { p_key: 'link:u:abc', p_limit: 12, p_window: 60 })
  })

  it('IT-ACT-32: returns seconds to wait from DB', async () => {
    m.rpc.mockResolvedValue({ data: 17, error: null })
    expect(await rateHit('track', 'u:1')).toBe(17)
  })

  it('IT-ACT-33: scopes are isolated (different key per scope)', async () => {
    await rateHit('track', 'u:1')
    await rateHit('view', 'u:1')
    const keys = m.rpc.mock.calls.map((c) => c[1].p_key)
    expect(new Set(keys).size).toBe(2)
  })

  it('IT-ACT-34: RPC error → 0 (fail open) and logs', async () => {
    m.rpc.mockResolvedValue({ data: 99, error: { message: 'x' } })
    expect(await rateHit('track', 'u:1')).toBe(0)
    expect(console.error).toHaveBeenCalled()
  })

  it('IT-ACT-35: RPC throws → 0 and logs', async () => {
    m.rpc.mockRejectedValue(new Error('net'))
    expect(await rateHit('track', 'u:1')).toBe(0)
    expect(console.error).toHaveBeenCalled()
  })

  it.each([[null], ['5'], [undefined], [true]])('IT-ACT-36: non-number DB result %j → 0', async (data) => {
    m.rpc.mockResolvedValue({ data, error: null })
    expect(await rateHit('track', 'u:1')).toBe(0)
  })

  it('SEC-ACT-37: missing SHARE_STATS_SALT in prod also fails open for guests (rateHit swallows the throw)', async () => {
    delete process.env.SHARE_STATS_SALT
    vi.stubEnv('NODE_ENV', 'production')
    expect(await rateHit('track')).toBe(0)
  })
})
