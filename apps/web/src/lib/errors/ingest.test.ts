import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: m.rpc }) }))

import { ingestError, normalizeError } from './ingest'

beforeEach(() => {
  m.rpc.mockReset().mockResolvedValue({ data: { ok: true }, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('normalizeError', () => {
  it('ING-01 scrubs, fingerprints and derives locale from the path', () => {
    const n = normalizeError({ kind: 'client', name: 'TypeError', message: 'bad a@b.com', stack: 'TypeError\n    at f (https://x.y/a.js?q=1:1:1)', url: 'https://x.y/th/a/x?token=1', ctx: { source: 'boundary', junk: 1 } })!
    expect(n.message).toBe('bad <email>')
    expect(n.url).toBe('/th/a/x')
    expect(n.locale).toBe('th')
    expect(n.ctx).toEqual({ source: 'boundary' })
    expect(n.fingerprint).toMatch(/^[0-9a-f]{32}$/)
    expect(n.topFrame).toBe('f @ /a.js')
  })
  it('ING-02 falls back to the name when the message is empty; nothing at all -> null', () => {
    expect(normalizeError({ kind: 'server', name: 'Boom', message: '' })!.message).toBe('Boom')
    expect(normalizeError({ kind: 'server' })).toBeNull()
  })
  it('ING-03 rejects an unknown kind', () => {
    expect(normalizeError({ kind: 'nope' as never, message: 'x' })).toBeNull()
  })
  it('ING-04 groups malformed Server Action bodies into one fingerprint', () => {
    const a = normalizeError({ kind: 'action', name: 'SyntaxError', message: `Unexpected token 'Z', "ZAP" is not valid JSON`, stack: 'SyntaxError\n    at a (https://x.y/a.js:1:1)' })!
    const b = normalizeError({ kind: 'action', name: 'SyntaxError', message: `Unexpected token '<', "<xsl:value"... is not valid JSON`, stack: 'SyntaxError\n    at b (https://x.y/b.js:2:2)' })!
    const c = normalizeError({ kind: 'action', name: 'SyntaxError', message: 'Unexpected non-whitespace character after JSON at position 66 (line 1 column 67)' })!
    expect(a.fingerprint).toBe(b.fingerprint)
    expect(a.fingerprint).toBe(c.fingerprint)
    expect(a.message).toBe('Malformed Server Action request body')
    expect(a.stack).toBeNull()
  })
  it('ING-05 SyntaxError from server/client/api keeps separate groups', () => {
    for (const kind of ['server', 'client', 'api'] as const) {
      const a = normalizeError({ kind, name: 'SyntaxError', message: `Unexpected token 'Z', "ZAP" is not valid JSON` })!
      const b = normalizeError({ kind, name: 'SyntaxError', message: `Unexpected token '<', "<xsl:value"... is not valid JSON` })!
      expect(a.fingerprint).not.toBe(b.fingerprint)
      expect(a.message).toContain('ZAP')
    }
  })
  it('ING-06 other action errors are untouched', () => {
    const t = normalizeError({ kind: 'action', name: 'TypeError', message: 'x is undefined' })!
    expect(t.message).toBe('x is undefined')
    // a SyntaxError that is not a JSON-parse message is a real bug and must keep its own group
    const s = normalizeError({ kind: 'action', name: 'SyntaxError', message: 'Invalid regular expression: /(/' })!
    expect(s.message).toBe('Invalid regular expression: /(/')
  })
})

describe('ingestError', () => {
  it('ING-10 calls error_ingest_svc with the expected params', async () => {
    expect(await ingestError({ kind: 'api', message: 'x', url: '/en/q' }, { userId: 'u1', ipHash: 'h', ua: 'UA' })).toBe('ok')
    const [fn, args] = m.rpc.mock.calls[0]
    expect(fn).toBe('error_ingest_svc')
    expect(args).toMatchObject({ p_kind: 'api', p_message: 'x', p_url: '/en/q', p_locale: 'en', p_user: 'u1', p_ip_hash: 'h', p_ua: 'UA' })
  })
  it('ING-11 maps rate_limited / invalid / rpc error / throw', async () => {
    m.rpc.mockResolvedValueOnce({ data: { ok: false, code: 'rate_limited' }, error: null })
    expect(await ingestError({ kind: 'api', message: 'x' })).toBe('limited')
    m.rpc.mockResolvedValueOnce({ data: { ok: false, code: 'invalid' }, error: null })
    expect(await ingestError({ kind: 'api', message: 'x' })).toBe('invalid')
    m.rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    expect(await ingestError({ kind: 'api', message: 'x' })).toBe('error')
    m.rpc.mockRejectedValueOnce(new Error('net'))
    expect(await ingestError({ kind: 'api', message: 'x' })).toBe('error')
  })
  it('ING-12 nothing to store -> invalid without touching the DB', async () => {
    expect(await ingestError({ kind: 'api' })).toBe('invalid')
    expect(m.rpc).not.toHaveBeenCalled()
  })
})
