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
    it('IT-CB-04 missing code -> login with error, does not call exchange', async () => {
        expect(loc(await call(''))).toBe('https://logify.test/th/login?error=auth')
        expect(h.exchange).not.toHaveBeenCalled()
    })
    it('IT-CB-05 exchange returns error -> login with error, does not forward next', async () => {
        h.exchange.mockResolvedValue({ error: { message: 'bad' } })
        const l = loc(await call('?code=abc&next=/th/me'))
        expect(l).toBe('https://logify.test/th/login?error=auth')
        expect(l).not.toContain('/th/me')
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

describe('GET /auth/callback: error handling', () => {
    it('IT-CB-10 empty string SITE_URL falls back to request origin', async () => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', '')
        const r = await call('?code=abc')
        expect(loc(r)).toBe('http://internal:3000/th')
    })
    it('IT-CB-11 exchangeCodeForSession throw -> login with error instead of 500', async () => {
        h.exchange.mockRejectedValue(new Error('network'))
        expect(loc(await call('?code=abc'))).toBe('https://logify.test/th/login?error=auth')
    })
    it('IT-CB-12 SITE_URL ending with // should not produce duplicate path', async () => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://logify.test//')
        expect(loc(await call('?code=abc&next=/th/me'))).toBe('https://logify.test/th/me')
    })
    // แผน 8.2: code ผิด/หมดอายุ -> redirect login พร้อม error (ตอนนี้ไปหน้าแรกเงียบๆ)
    it('IT-CB-15 exchange error -> redirects to /login with error param', async () => {
        h.exchange.mockResolvedValue({ error: { message: 'expired' } })
        expect(loc(await call('?code=abc'))).toBe('https://logify.test/th/login?error=auth')
    })
    it('IT-CB-13 an en next path keeps the user on /en when the exchange fails', async () => {
        h.exchange.mockResolvedValue({ error: { message: 'bad' } })
        expect(loc(await call('?code=abc&next=/en/me'))).toBe('https://logify.test/en/login?error=auth')
    })
    // ตั้งใจรับเฉพาะ PKCE ?code= (อีเมลใช้ {{ .ConfirmationURL }}); token_hash ผ่าน GET เปิดช่อง login CSRF
    it.each(['?token_hash=abc&type=recovery', '?error=access_denied&error_description=<script>'])(
        'IT-CB-14 %s -> login with a fixed error, nothing reflected', async (qs) => {
            expect(loc(await call(qs))).toBe('https://logify.test/th/login?error=auth')
            expect(h.exchange).not.toHaveBeenCalled()
        })
})