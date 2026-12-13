import { describe, it, expect } from 'vitest'
import { scrubCtx, scrubStack, scrubText, scrubUrl } from './scrub'

describe('scrubText', () => {
  it('SCR-01 removes emails, JWTs, bearer tokens, prefixed secrets and IPs', () => {
    const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTYifQ', 'abcdefghijk'].join('.')
    const sk = ['sk', 'live', 'abcdefghijkl'].join('_')
    const out = scrubText(`a@b.com ${jwt} Bearer abcdefgh12345 ${sk} 10.0.0.1`)
    expect(out).toBe('<email> <jwt> Bearer <token> <secret> <ip>')
  })
  it('SCR-02 masks the value of secret-looking query params but keeps the key', () => {
    expect(scrubText('GET /x?token=abc123&page=2&password=hunter2')).toBe('GET /x?token=<redacted>&page=2&password=<redacted>')
  })
  it('SCR-03 masks very long opaque tokens', () => {
    expect(scrubText(`id ${'a'.repeat(45)} end`)).toBe('id <token> end')
  })
  it('SCR-04 strips NUL/control chars (Postgres cannot store \\u0000) but keeps newlines', () => {
    expect(scrubText('a\u0000b\u0007c\nd')).toBe('abc\nd')
  })
  it('SCR-05 truncates and tolerates non-strings', () => {
    expect(scrubText('ab '.repeat(300), 500)).toHaveLength(500)
    for (const v of [null, undefined, 5, {}, []]) expect(scrubText(v)).toBe('')
  })
})

describe('scrubUrl', () => {
  it('SCR-10 keeps only the path: no origin, query or hash', () => {
    expect(scrubUrl('https://logify.app/th/a/hello?token=x#frag')).toBe('/th/a/hello')
    expect(scrubUrl('/en/me?x=1')).toBe('/en/me')
  })
  it('SCR-11 replaces UUIDs with :id and decodes Thai paths', () => {
    expect(scrubUrl('/th/b/3f2b8c1e-0a4d-4e6f-9b1a-2c3d4e5f6a7b')).toBe('/th/b/:id')
    expect(scrubUrl('/th/a/' + encodeURIComponent('สวัสดี'))).toBe('/th/a/สวัสดี')
  })
  it('SCR-12 rejects things that are not urls', () => {
    for (const v of ['javascript:alert(1)', 'abc', '', null, 5]) expect(scrubUrl(v)).toBeNull()
  })
})

describe('scrubStack', () => {
  it('SCR-20 removes origins and query strings from frames', () => {
    const s = 'Error: x\n    at f (https://logify.app/_next/static/chunks/app/page-1.js?v=2:10:20)'
    expect(scrubStack(s)).toBe('Error: x\nat f (/_next/static/chunks/app/page-1.js:10:20)'.replace('\nat', '\nat'))
  })
  it('SCR-21 caps lines and length; empty -> null', () => {
    const many = Array.from({ length: 100 }, (_, i) => `at fn${i} (/a.js:1:1)`).join('\n')
    expect(scrubStack(many)!.split('\n')).toHaveLength(40)
    expect(scrubStack('   ')).toBeNull()
    expect(scrubStack(undefined)).toBeNull()
  })
})

describe('scrubCtx', () => {
  it('SCR-30 keeps only whitelisted keys with short string values', () => {
    expect(scrubCtx({ source: 'boundary', viewport: '10x20', evil: 'x', email: 'a@b.com', digest: 123, theme: { a: 1 } }))
      .toEqual({ source: 'boundary', viewport: '10x20', digest: '123' })
  })
  it('SCR-31 non-objects -> {}', () => {
    for (const v of [null, 'x', [], 5]) expect(scrubCtx(v)).toEqual({})
  })
})
