import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ ingest: vi.fn(), uid: vi.fn(), ip: vi.fn() }))
vi.mock('@/lib/errors/ingest', () => ({ ingestError: m.ingest }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: m.uid }))
vi.mock('@/features/articles/lib/share/share-actor', () => ({ clientIp: m.ip }))

import * as route from './route'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36'
const ok = { name: 'TypeError', message: 'boom', stack: 'at a', url: '/th/x', ctx: { source: 'boundary' } }
const post = (body: unknown, o: { ua?: string | null; origin?: string; raw?: string; headers?: Record<string, string> } = {}) => {
  const h: Record<string, string> = { ...(o.headers ?? {}) }
  if (o.ua !== null) h['user-agent'] = o.ua ?? UA
  if (o.origin) h.origin = o.origin
  return route.POST(new Request('http://t/api/errors', { method: 'POST', headers: h, body: o.raw ?? JSON.stringify(body) }))
}
const noStore = async (res: Response) => { expect(res.status).toBe(204); expect(m.ingest).not.toHaveBeenCalled() }

beforeEach(() => {
  m.ingest.mockReset().mockResolvedValue('ok')
  m.uid.mockReset().mockResolvedValue('user-1')
  m.ip.mockReset().mockReturnValue('1.2.3.4')
})

describe('POST /api/errors', () => {
  it('ERR-01 stores: 204, kind forced to client, user + hashed ip + ua passed', async () => {
    const res = await post({ ...ok, kind: 'server' })
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    const [raw, meta] = m.ingest.mock.calls[0]
    expect(raw).toMatchObject({ kind: 'client', name: 'TypeError', message: 'boom', url: '/th/x', ctx: { source: 'boundary' } })
    expect(meta.userId).toBe('user-1')
    expect(meta.ipHash).toMatch(/^[0-9a-f]{32}$/)
    expect(JSON.stringify(meta)).not.toContain('1.2.3.4')
    expect(meta.ua).toBe(UA)
  })
  it('ERR-02 guest -> userId null; auth failure does not block the report', async () => {
    m.uid.mockResolvedValue(null); await post(ok)
    expect(m.ingest.mock.calls[0][1].userId).toBeNull()
    m.uid.mockRejectedValue(new Error('auth down')); await post({ ...ok, message: 'again' })
    expect(m.ingest.mock.calls[1][1].userId).toBeNull()
  })
  it('ERR-03 no client ip -> no ip hash (only the global ceiling applies)', async () => {
    m.ip.mockReturnValue(''); await post(ok)
    expect(m.ingest.mock.calls[0][1].ipHash).toBeNull()
  })
  it('ERR-03b production without a salt: stable within the instance, but not the guessable dev constant', async () => {
    const keep = { a: process.env.SUPPORT_HASH_SALT, b: process.env.SHARE_STATS_SALT }
    delete process.env.SUPPORT_HASH_SALT; delete process.env.SHARE_STATS_SALT
    try {
      await post(ok)
      const dev = m.ingest.mock.calls[0][1].ipHash
      vi.stubEnv('NODE_ENV', 'production')
      await post({ ...ok, message: 'again' }); await post({ ...ok, message: 'third' })
      const [p1, p2] = [m.ingest.mock.calls[1][1].ipHash, m.ingest.mock.calls[2][1].ipHash]
      expect(p1).toBe(p2); expect(p1).not.toBe(dev); expect(p1).toMatch(/^[0-9a-f]{32}$/)
    } finally {
      vi.unstubAllEnvs()
      if (keep.a !== undefined) process.env.SUPPORT_HASH_SALT = keep.a
      if (keep.b !== undefined) process.env.SHARE_STATS_SALT = keep.b
    }
  })
  it('ERR-04 ignored: missing UA, bots, cross-origin', async () => {
    await noStore(await post(ok, { ua: null }))
    await noStore(await post(ok, { ua: 'Googlebot/2.1' }))
    await noStore(await post(ok, { origin: 'http://evil.test' }))
  })
  it('ERR-05 same-origin Origin header is accepted', async () => {
    await post(ok, { origin: 'http://t' })
    expect(m.ingest).toHaveBeenCalledTimes(1)
  })
  it.each([['invalid JSON', '{'], ['empty', ''], ['null', 'null'], ['array', '[]'], ['string', '"x"']])('ERR-06 %s', async (_n, raw) => {
    await noStore(await post(null, { raw }))
  })
  it.each([['no message', { name: 'x' }], ['blank message', { message: '   ' }], ['numeric message', { message: 5 }]])('ERR-07 %s', async (_n, b) => {
    await noStore(await post(b))
  })
  it('ERR-08 body above 8 KB is ignored (content-length and actual size)', async () => {
    await noStore(await post(null, { raw: JSON.stringify({ message: 'x'.repeat(9000) }) }))
    await noStore(await post(ok, { headers: { 'content-length': '99999' } }))
  })
  it('ERR-09 exports only POST', () => {
    const r = route as unknown as Record<string, unknown>
    for (const k of ['GET', 'PUT', 'PATCH', 'DELETE']) expect(r[k]).toBeUndefined()
  })
})
