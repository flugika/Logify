// apps/web/src/features/auth/lib/auth-href.test.ts   P0 (open-redirect chain)
import { describe, it, expect } from 'vitest'
import { authHref } from './auth-href'
import { safeNext } from '@/lib/auth/safe-next'

describe('authHref', () => {
    it('UT-AHREF-01 prefixes the locale and keeps the path verbatim', () => {
        expect(authHref('th', '/login')).toBe('/th/login')
        expect(authHref('en', '/forgot-password')).toBe('/en/forgot-password')
    })

    it.each([[undefined], ['']])('UT-AHREF-02 next=%j adds no query string', (next) => {
        expect(authHref('th', '/signup', next)).toBe('/th/signup')
    })

    it('UT-AHREF-03 encodes next as ONE query value (/ ? & = # space survive a round trip)', () => {
        const next = '/th/search?q=a b&x=1#top'
        const href = authHref('th', '/login', next)
        expect(href).toBe('/th/login?next=%2Fth%2Fsearch%3Fq%3Da%20b%26x%3D1%23top')
        const u = new URL(href, 'http://x.test')
        expect([...u.searchParams.keys()]).toEqual(['next'])
        expect(u.searchParams.get('next')).toBe(next)
        expect(u.hash).toBe('')
    })

    it('UT-AHREF-04 Thai + emoji next round-trips', () => {
        const next = '/th/a/สวัสดี-🌏?tab=ความเห็น'
        const u = new URL(authHref('th', '/login', next), 'http://x.test')
        expect(u.searchParams.get('next')).toBe(next)
    })

    it('UT-AHREF-05 does NOT sanitise next (by design: safeNext runs where next is consumed)', () => {
        expect(authHref('en', '/login', '//evil.com')).toBe('/en/login?next=%2F%2Fevil.com')
    })

    it.each(['//evil.com', 'https://evil.com', '/\\evil.com', '/\t/evil.com', 'javascript:alert(1)'])(
        'UT-AHREF-06 hostile next %j never survives authHref -> safeNext',
        (hostile) => {
            const decoded = new URL(authHref('en', '/login', hostile), 'http://x.test').searchParams.get('next')!
            expect(safeNext(decoded, 'en')).toBe('/en')
        },
    )

    it('UT-AHREF-07 a clean in-app next survives authHref -> safeNext unchanged', () => {
        const decoded = new URL(authHref('en', '/login', '/en/me'), 'http://x.test').searchParams.get('next')!
        expect(safeNext(decoded, 'en')).toBe('/en/me')
    })
})