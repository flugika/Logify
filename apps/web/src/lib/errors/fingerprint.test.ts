import { describe, it, expect } from 'vitest'
import { fingerprintOf, normalizeMessage, topFrame } from './fingerprint'

const v8 = (loc: string) => `Error: boom\n    at render (${loc})\n    at next (node:internal/x:1:1)`

describe('normalizeMessage', () => {
  it('FP-01 replaces ids, urls, hex and long numbers', () => {
    expect(normalizeMessage('x 3f2b8c1e-0a4d-4e6f-9b1a-2c3d4e5f6a7b at https://a.b/c 0xdeadbeef 12345 ok 12'))
      .toBe('x <id> at <url> <hex> <n> ok 12')
  })
})

describe('topFrame', () => {
  it('FP-02 ignores line/column and chunk hashes', () => {
    const a = topFrame(v8('/_next/static/chunks/app/page-3f2a9b1c.js:1:2345'))
    const b = topFrame(v8('/_next/static/chunks/app/page-aaaaaaaa.js:9:9'))
    expect(a).toBe(b)
    expect(a).toBe('render @ /_next/static/chunks/app/page.js')
  })
  it('FP-03 parses Firefox/Safari frames and skips node internals', () => {
    expect(topFrame('foo@/a/b.js:1:2\nbar@/c.js:3:4')).toBe('foo @ /a/b.js')
    expect(topFrame('Error\n    at x (node:internal/y:1:1)\n    at app (/src/z.ts:5:5)')).toBe('app @ /src/z.ts')
  })
  it('FP-04 no stack -> null', () => {
    expect(topFrame(null)).toBeNull()
    expect(topFrame('just text')).toBeNull()
  })
})

describe('fingerprintOf', () => {
  const base = { kind: 'server', name: 'TypeError', message: 'user 3f2b8c1e-0a4d-4e6f-9b1a-2c3d4e5f6a7b not found', stack: v8('/a.js:1:1') }
  it('FP-05 is 32 hex chars and stable across ids/line numbers', () => {
    const f = fingerprintOf(base)
    expect(f).toMatch(/^[0-9a-f]{32}$/)
    expect(fingerprintOf({ ...base, message: 'user 00000000-0000-4000-8000-000000000000 not found', stack: v8('/a.js:7:7') })).toBe(f)
  })
  it('FP-06 differs by kind, name, message or frame', () => {
    const f = fingerprintOf(base)
    expect(fingerprintOf({ ...base, kind: 'client' })).not.toBe(f)
    expect(fingerprintOf({ ...base, name: 'RangeError' })).not.toBe(f)
    expect(fingerprintOf({ ...base, message: 'other' })).not.toBe(f)
    expect(fingerprintOf({ ...base, stack: v8('/b.js:1:1') })).not.toBe(f)
  })
})
