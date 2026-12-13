import { describe, it, expect } from 'vitest'
import { safeNext } from './safe-next'

const ORIGIN = 'https://logify.test'
/** Where a browser would really end up. */
const originOf = (path: string) => new URL(path, ORIGIN).origin

describe('safeNext', () => {
    it.each(['/', '/me', '/th/write?x=1', '/en/settings/plan#top', '/th/a/สวัสดี', '/th/a/%E0%B8%81', '/a/ไทย-mix-✨'])(
        'UT-NEXT-01 keeps the internal path %s', (next) => {
            expect(safeNext(next, 'th')).toBe(next)
        })

    it.each(['https://evil.com', 'http://evil.com', 'evil.com', 'th/me'])(
        'UT-NEXT-02 rejects a value that does not start with a slash: %s', (next) => {
            expect(safeNext(next, 'th')).toBe('/th')
        })

    it.each(['//evil.com', '///evil.com', '/\\evil.com', '\\\\evil.com', '  //evil.com ', '\t//evil.com'])(
        'UT-NEXT-03 rejects the protocol-relative form %j', (next) => {
            expect(safeNext(next, 'th')).toBe('/th')
        })

    it.each(['javascript:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:msgbox(1)'])(
        'UT-NEXT-04 rejects the scheme URL %s', (next) => {
            expect(safeNext(next, 'th')).toBe('/th')
        })

    it.each([null, undefined, ''])('UT-NEXT-05 falls back to the locale home for %j', (next) => {
        expect(safeNext(next, 'en')).toBe('/en')
    })

    it.each(['%2F%2Fevil.com', '/%2Fevil.com', '/%5Cevil.com'])(
        'UT-NEXT-06 never leaves our origin for the still-encoded value %s', (next) => {
            expect(originOf(safeNext(next, 'th'))).toBe(ORIGIN)
        })

    // Regression F-01 (P0): URL parsers strip TAB/LF/CR, so "/<TAB>/evil.com" becomes "//evil.com".
    for (const next of ['/\t/evil.com', '/\n/evil.com', '/\r/evil.com', '/\t\\evil.com']) {
        it(`UT-NEXT-07 never leaves our origin for ${JSON.stringify(next)}`, () => {
            expect(originOf(safeNext(next, 'th'))).toBe(ORIGIN)
        })
    }

    // Regression F-02: plan section 4.3 expects the default for these two inputs.
    it('UT-NEXT-08 falls back when next is longer than 2000 characters', () => {
        expect(safeNext(`/${'a'.repeat(2000)}`, 'th')).toBe('/th')
    })
    it('UT-NEXT-09 falls back when next is an array (?next=/a&next=/b)', () => {
        expect(safeNext(['/a', '/b'] as unknown as string, 'th')).toBe('/th')
    })

    it.each(['/login', '/th/login', '/en/signup', '/th/login?error=auth', '/en/signup/'])(
        'UT-NEXT-10 auth page %s falls back to the locale home', (next) => {
            expect(safeNext(next, 'th')).toBe('/th')
        })
})
