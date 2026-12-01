// วางที่ apps/web/src/app/auth/callback/route.test.ts
// ยังไม่ได้รันใน repo จริง
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({ exchange: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
    createClient: async () => ({ auth: { exchangeCodeForSession: h.exchange } }),
}))

import { GET } from './route'

const call = (qs: string, origin = 'http://internal:3000') => GET(new Request(`${origin}/auth/callback${qs}`))
const loc = (r: Response) => r.headers.get('location')

beforeEach(() => {
    h.exchange.mockReset()
    h.exchange.mockResolvedValue({ error: null })
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://logify.test')
})
afterEach(() => vi.unstubAllEnvs())

describe('GET /auth/callback', () => {
    it('IT-CB-01 valid code -> redirects to site + next', async () => {
        const r = await call('?code=abc&next=/th/me')
        expect(h.exchange).toHaveBeenCalledWith('abc')
        expect(loc(r)).toBe('https://logify.test/th/me')
    })
    it('IT-CB-02 missing next -> /th', async () => {
        expect(loc(await call('?code=abc'))).toBe('https://logify.test/th')
    })
    it.each(['//evil.com', 'https://evil.com', '/\t/evil.com', '/\\evil.com', 'javascript:alert(1)'])(
        'IT-CB-03 unsafe next %j does not redirect outside site', async (n) => {
            const r = await call(`?code=abc&next=${encodeURIComponent(n)}`)
            expect(loc(r)).toBe('https://logify.test/th')
        })
    it('IT-CB-04 missing code -> home page, does not call exchange', async () => {
        expect(loc(await call(''))).toBe('https://logify.test/')
        expect(h.exchange).not.toHaveBeenCalled()
    })
    it('IT-CB-05 exchange returns error -> does not forward next (current behavior: home page)', async () => {
        h.exchange.mockResolvedValue({ error: { message: 'bad' } })
        expect(loc(await call('?code=abc&next=/th/me'))).not.toContain('/th/me')
    })
    it('IT-CB-06 strips a single trailing slash from SITE_URL', async () => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://logify.test/')
        expect(loc(await call('?code=abc&next=/th/me'))).toBe('https://logify.test/th/me')
    })
    it('IT-CB-07 ignores spoofable x-forwarded-host / Host when SITE_URL is set', async () => {
        const req = new Request('http://internal:3000/auth/callback?code=abc', {
            headers: { 'x-forwarded-host': 'evil.com', origin: 'https://evil.com' },
        })
        expect(loc(await GET(req))).toMatch(/^https:\/\/logify\.test\//)
    })
    it('IT-CB-08 unset SITE_URL (undefined) -> uses request origin', async () => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', undefined as unknown as string)
        expect(loc(await call('?code=abc&next=/th/me'))).toBe('http://internal:3000/th/me')
    })
    it('IT-CB-09 status is 307', async () => {
        expect((await call('?code=abc')).status).toBe(307)
    })
})

describe('GET /auth/callback: ช่องว่างที่พบ', () => {
    it.fails('IT-CB-10 empty string SITE_URL should fall back to origin (currently ?? does not fall back -> redirect("/th") is not a full URL and throws)', async () => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', '')
        const r = await call('?code=abc')
        expect(loc(r)).toBe('http://internal:3000/th')
    })
    it.fails('IT-CB-11 exchangeCodeForSession throw should redirect to home page instead of 500', async () => {
        h.exchange.mockRejectedValue(new Error('network'))
        expect(loc(await call('?code=abc'))).toBe('https://logify.test/')
    })
    it.fails('IT-CB-12 SITE_URL ending with // should not produce duplicate path', async () => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://logify.test//')
        expect(loc(await call('?code=abc&next=/th/me'))).toBe('https://logify.test/th/me')
    })
    // แผน 8.2: code ผิด/หมดอายุ -> redirect login พร้อม error (ตอนนี้ไปหน้าแรกเงียบๆ)
    it.fails('IT-CB-15 exchange error -> redirects to /login with error param', async () => {
        h.exchange.mockResolvedValue({ error: { message: 'expired' } })
        const l = loc(await call('?code=abc'))
        expect(l).toMatch(/\/login\?.*error=/)
    })
    it.fails('IT-CB-16 missing code -> redirects to /login with error', async () => {
        expect(loc(await call(''))).toMatch(/\/login\?.*error=/)
    })
    it.todo('IT-CB-13 en locale users are always sent to /th because route passes hardcoded locale (policy)')
    it.todo('IT-CB-14 token_hash+type links (verifyOtp) and error/error_description params are unhandled')
})