// apps/web/src/features/auth/lib/reset.test.ts   P0 (account recovery + email quota abuse)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({
    hdr: new Map<string, string>(),
    rpc: vi.fn(),
    reset: vi.fn(),
    createClient: vi.fn(),
    adminThrows: false,
}))

vi.mock('next/headers', () => ({
    headers: async () => ({ get: (k: string) => h.hdr.get(k.toLowerCase()) ?? null }),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { if (h.adminThrows) throw new Error('no service key'); return { rpc: h.rpc } } }))
vi.mock('@/lib/supabase/server', () => ({
    createClient: async () => { h.createClient(); return { auth: { resetPasswordForEmail: h.reset } } },
}))

import { requestPasswordReset } from './reset'

const rl = (data: unknown, error: unknown = null) => ({ data, error })
const OK = { ok: true }
const keys = () => h.rpc.mock.calls.map((c) => (c[1] as { p_key: string }).p_key)
let errSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
    vi.clearAllMocks()
    h.adminThrows = false
    h.hdr.clear()
    h.rpc.mockImplementation(async () => rl(true))
    h.reset.mockResolvedValue({ error: null })
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://logify.test')
    vi.stubEnv('NODE_ENV', 'test')
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => { vi.unstubAllEnvs(); errSpy.mockRestore() })

describe('requestPasswordReset: validation', () => {
    it.each(['', '   ', 'abc', 'a@b', 'a b@c.de', '@b.co', 'a'.repeat(250) + '@b.co'])(
        'IT-RESET-01 invalid email %j -> invalid_email, nothing else touched',
        async (email) => {
            expect(await requestPasswordReset(email, 'th')).toEqual({ ok: false, error: 'invalid_email' })
            expect(h.rpc).not.toHaveBeenCalled()
            expect(h.createClient).not.toHaveBeenCalled()
            expect(h.reset).not.toHaveBeenCalled()
        },
    )
    it('IT-RESET-02 254 chars is the longest accepted email', async () => {
        expect(await requestPasswordReset('a'.repeat(249) + '@b.co', 'th')).toEqual(OK)
        expect(h.reset).toHaveBeenCalledTimes(1)
    })
    it.each([null, undefined, 123])('IT-RESET-03 non-string %j does not throw', async (v) => {
        await expect(requestPasswordReset(v as never, 'th')).resolves.toEqual({ ok: false, error: 'invalid_email' })
    })
    it('IT-RESET-04 trims + lowercases the email sent to Supabase', async () => {
        await requestPasswordReset('  User@Example.COM ', 'th')
        expect(h.reset).toHaveBeenCalledWith('user@example.com', expect.any(Object))
    })
})

describe('requestPasswordReset: redirectTo (never built from request headers)', () => {
    it('IT-RESET-05 uses NEXT_PUBLIC_SITE_URL + callback?next=/{locale}/reset-password, forwards captchaToken', async () => {
        await requestPasswordReset('a@b.co', 'en', 'tok')
        expect(h.reset).toHaveBeenCalledWith('a@b.co', {
            redirectTo: 'https://logify.test/auth/callback?next=%2Fen%2Freset-password',
            captchaToken: 'tok',
        })
    })
    it('IT-RESET-06 trailing slash on the site url is stripped', async () => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://logify.test/')
        await requestPasswordReset('a@b.co', 'th')
        expect(h.reset.mock.calls[0][1].redirectTo).toBe('https://logify.test/auth/callback?next=%2Fth%2Freset-password')
    })
    it.each(['xx', '/evil.com', '//evil.com', 'EN', ''])('IT-RESET-07 invalid locale %j -> th', async (l) => {
        await requestPasswordReset('a@b.co', l)
        expect(h.reset.mock.calls[0][1].redirectTo).toBe('https://logify.test/auth/callback?next=%2Fth%2Freset-password')
    })
    it('IT-RESET-08 spoofed Host / Origin / X-Forwarded-Host do not change the link origin', async () => {
        for (const k of ['host', 'origin', 'x-forwarded-host']) h.hdr.set(k, 'evil.example')
        await requestPasswordReset('a@b.co', 'th')
        expect(h.reset.mock.calls[0][1].redirectTo.startsWith('https://logify.test/')).toBe(true)
    })
    it.each(['development', 'test'])('IT-RESET-09 no site url outside production (%s) -> http://localhost:3000', async (env) => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', '')
        vi.stubEnv('NODE_ENV', env)
        await requestPasswordReset('a@b.co', 'th')
        expect(h.reset.mock.calls[0][1].redirectTo.startsWith('http://localhost:3000/auth/callback')).toBe(true)
    })
    it('IT-RESET-10 production without site url: answers { ok: true }, logs, sends nothing (no config leak)', async () => {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', '')
        vi.stubEnv('NODE_ENV', 'production')
        expect(await requestPasswordReset('a@b.co', 'th')).toEqual(OK)
        expect(h.reset).not.toHaveBeenCalled()
        expect(errSpy).toHaveBeenCalledWith('[reset] NEXT_PUBLIC_SITE_URL is not set')
    })
})

describe('requestPasswordReset: no account enumeration', () => {
    it('IT-RESET-11 success, Supabase error and unknown account all answer exactly { ok: true }', async () => {
        const success = await requestPasswordReset('a@b.co', 'th')
        h.reset.mockResolvedValue({ error: { message: 'boom' } })
        const failure = await requestPasswordReset('a@b.co', 'th')
        expect(success).toEqual(OK)
        expect(failure).toEqual(success)
    })
    it('IT-RESET-12 logs only the Supabase message (not the email) on failure', async () => {
        h.reset.mockResolvedValue({ error: { message: 'boom' } })
        await requestPasswordReset('secret@b.co', 'th')
        expect(errSpy).toHaveBeenCalledWith('[reset] resetPasswordForEmail failed', 'boom')
        expect(JSON.stringify(errSpy.mock.calls)).not.toContain('secret@b.co')
    })
})

describe('requestPasswordReset: rate limit', () => {
    it('IT-RESET-13 two counters: per IP (10/h) and per IP+email (2/h, email lowercased, cut to 100 chars)', async () => {
        h.hdr.set('x-vercel-forwarded-for', '1.1.1.1')
        await requestPasswordReset('A@B.co', 'th')
        expect(h.rpc).toHaveBeenNthCalledWith(1, 'check_rate_limit', { p_key: 'reset:ip:1.1.1.1', p_max: 10, p_window_seconds: 3600 })
        expect(h.rpc).toHaveBeenNthCalledWith(2, 'check_rate_limit', { p_key: 'reset:ipemail:1.1.1.1:a@b.co', p_max: 2, p_window_seconds: 3600 })
        h.rpc.mockClear()
        const long = 'x'.repeat(120) + '@b.co'
        await requestPasswordReset(long, 'th')
        expect(keys()).toContain(`reset:ipemail:1.1.1.1:${long.slice(0, 100)}`)
    })
    it('IT-RESET-14 header precedence: x-vercel-forwarded-for > x-real-ip > x-forwarded-for[0] > unknown', async () => {
        h.hdr.set('x-vercel-forwarded-for', '1.1.1.1'); h.hdr.set('x-real-ip', '2.2.2.2'); h.hdr.set('x-forwarded-for', '3.3.3.3, 4.4.4.4')
        await requestPasswordReset('a@b.co', 'th'); expect(keys()[0]).toBe('reset:ip:1.1.1.1')
        h.hdr.delete('x-vercel-forwarded-for'); h.rpc.mockClear()
        await requestPasswordReset('a@b.co', 'th'); expect(keys()[0]).toBe('reset:ip:2.2.2.2')
        h.hdr.delete('x-real-ip'); h.rpc.mockClear()
        await requestPasswordReset('a@b.co', 'th'); expect(keys()[0]).toBe('reset:ip:3.3.3.3')
        h.hdr.clear(); h.rpc.mockClear()
        await requestPasswordReset('a@b.co', 'th'); expect(keys()[0]).toBe('reset:ip:unknown')
    })
    it('IT-RESET-15 over the per-IP limit -> rate_limited; short-circuits (1 rpc), no PKCE client, no email', async () => {
        h.rpc.mockImplementation(async (_n: string, a: { p_key: string }) => rl(!a.p_key.startsWith('reset:ip:')))
        expect(await requestPasswordReset('a@b.co', 'th')).toEqual({ ok: false, error: 'rate_limited' })
        expect(h.rpc).toHaveBeenCalledTimes(1)
        expect(h.createClient).not.toHaveBeenCalled()
        expect(h.reset).not.toHaveBeenCalled()
    })
    it('IT-RESET-16 over the per-IP+email limit -> rate_limited without sending', async () => {
        h.rpc.mockImplementation(async (_n: string, a: { p_key: string }) => rl(!a.p_key.startsWith('reset:ipemail:')))
        expect(await requestPasswordReset('a@b.co', 'th')).toEqual({ ok: false, error: 'rate_limited' })
        expect(h.reset).not.toHaveBeenCalled()
    })
    it('IT-RESET-17 limiter error -> fail open: logs and still sends', async () => {
        const err = { message: 'down' }
        h.rpc.mockImplementation(async () => rl(null, err))
        expect(await requestPasswordReset('a@b.co', 'th')).toEqual(OK)
        expect(errSpy).toHaveBeenCalledWith('[reset] rate limit check failed', err)
        expect(h.reset).toHaveBeenCalledTimes(1)
    })
    it.each(['true', 1, null, undefined])('IT-RESET-18 limiter data %j (not strictly true) is treated as limited', async (d) => {
        h.rpc.mockImplementation(async () => rl(d))
        expect(await requestPasswordReset('a@b.co', 'th')).toEqual({ ok: false, error: 'rate_limited' })
    })
})

describe('requestPasswordReset: parity with login() (F-B4-02/03, fixed)', () => {
    it('IT-RESET-19 x-vercel-forwarded-for list uses the first entry like login()', async () => {
        h.hdr.set('x-vercel-forwarded-for', '1.1.1.1, 9.9.9.9')
        await requestPasswordReset('a@b.co', 'th')
        expect(keys()[0]).toBe('reset:ip:1.1.1.1')
    })
    it('IT-RESET-20 an EMPTY x-vercel-forwarded-for falls through to x-real-ip like login()', async () => {
        h.hdr.set('x-vercel-forwarded-for', ''); h.hdr.set('x-real-ip', '2.2.2.2')
        await requestPasswordReset('a@b.co', 'th')
        expect(keys()[0]).toBe('reset:ip:2.2.2.2')
    })
    it('IT-RESET-21 limiter rpc throwing returns a ResetRequestResult instead of a 500', async () => {
        h.rpc.mockImplementation(async () => { throw new Error('network') })
        await expect(requestPasswordReset('a@b.co', 'th')).resolves.toHaveProperty('ok')
    })
    it('IT-RESET-23 whitespace-only x-vercel-forwarded-for falls through', async () => {
        h.hdr.set('x-vercel-forwarded-for', '  '); h.hdr.set('x-real-ip', '2.2.2.2')
        await requestPasswordReset('a@b.co', 'th')
        expect(keys()[0]).toBe('reset:ip:2.2.2.2')
    })
    it('IT-RESET-25 limiter rejecting logs the thrown error and still sends', async () => {
        const e = new Error('network')
        h.rpc.mockImplementation(async () => { throw e })
        expect(await requestPasswordReset('a@b.co', 'th')).toEqual(OK)
        expect(errSpy).toHaveBeenCalledWith('[reset] rate limit check failed', e)
        expect(h.reset).toHaveBeenCalledTimes(1)
    })
})

describe('requestPasswordReset: hardening (rev 2) and open items', () => {
    it('IT-RESET-24 a hostile 5 KB forwarded-for value cannot bloat the rate-limit key', async () => {
        h.hdr.set('x-forwarded-for', 'x'.repeat(5000))
        await requestPasswordReset('a@b.co', 'th')
        expect(keys()[0].length).toBeLessThanOrEqual('reset:ip:'.length + 64)
    })
    it('IT-RESET-21b createAdminClient() throwing (missing service key) -> fail open: logs and still sends', async () => {
        h.adminThrows = true
        expect(await requestPasswordReset('a@b.co', 'th')).toEqual(OK)
        expect(h.rpc).not.toHaveBeenCalled()
        expect(h.reset).toHaveBeenCalledTimes(1)
    })
    it('IT-RESET-21c resetPasswordForEmail throwing -> { ok: true } (same answer as success)', async () => {
        h.reset.mockRejectedValue(new Error('smtp'))
        expect(await requestPasswordReset('a@b.co', 'th')).toEqual(OK)
    })
    it('IT-RESET-26 x-real-ip with surrounding spaces is trimmed', async () => {
        h.hdr.set('x-real-ip', '  2.2.2.2  ')
        await requestPasswordReset('a@b.co', 'th')
        expect(keys()[0]).toBe('reset:ip:2.2.2.2')
    })
    it('IT-RESET-22 headers missing: the shared unknown bucket gets a higher cap (100/h)', async () => {
        await requestPasswordReset('a@b.co', 'th')
        expect(h.rpc).toHaveBeenNthCalledWith(1, 'check_rate_limit', { p_key: 'reset:ip:unknown', p_max: 100, p_window_seconds: 3600 })
    })
})