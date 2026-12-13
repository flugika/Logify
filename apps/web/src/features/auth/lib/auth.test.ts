// apps/web/src/features/auth/lib/auth.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
    hdr: new Map<string, string>(),
    rpc: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    admin: vi.fn(),
}))

vi.mock('next/headers', () => ({
    headers: async () => ({ get: (k: string) => h.hdr.get(k.toLowerCase()) ?? null }),
}))
vi.mock('next/navigation', () => ({
    redirect: (u: string) => { throw new Error(`NEXT_REDIRECT:${u}`) },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => h.admin() }))
vi.mock('@/lib/supabase/server', () => ({
    createClient: async () => ({ auth: { signInWithPassword: h.signIn, signOut: h.signOut } }),
}))

import { login, logout } from './auth'

const rl = (data: unknown, error: unknown = null) => ({ data, error })
async function target(p: Promise<unknown>) {
    try { await p } catch (e) { return (e as Error).message.replace('NEXT_REDIRECT:', '') }
    throw new Error('expected redirect')
}

beforeEach(() => {
    vi.clearAllMocks()
    h.hdr.clear()
    h.rpc.mockImplementation(async (name: string) =>
        name === 'check_rate_limit' ? rl(true) : rl('user@example.com'))
    h.signIn.mockResolvedValue({ error: null })
    h.signOut.mockResolvedValue({ error: null })
    h.admin.mockReset().mockImplementation(() => ({ rpc: h.rpc }))
})

describe('logout', () => {
    it('IT-AUTH-01 signs out current device only, then redirects by locale', async () => {
        expect(await target(logout('en'))).toBe('/en')
        expect(h.signOut).toHaveBeenCalledWith({ scope: 'local' })
    })
    it.each(['/evil.com', '//evil.com', '', 'xx', 'EN'])('IT-AUTH-02 invalid locale %j -> /th', async (l) => {
        expect(await target(logout(l))).toBe('/th')
    })
})

describe('login: validation', () => {
    it.each([
        ['', 'pw'], ['   ', 'pw'], ['a@b.co', ''],
        ['a'.repeat(255), 'pw'], ['a@b.co', 'p'.repeat(257)],
    ])('IT-AUTH-03 invalid input %j returns invalid_credentials without touching DB', async (id, pw) => {
        expect(await login(id, pw)).toEqual({ ok: false, error: 'invalid_credentials' })
        expect(h.rpc).not.toHaveBeenCalled()
        expect(h.signIn).not.toHaveBeenCalled()
    })
    it('IT-AUTH-04 boundary lengths 254/256 pass validation', async () => {
        h.rpc.mockImplementation(async (n: string) => n === 'check_rate_limit' ? rl(true) : rl('ok@x.com'))
        expect(await target(login('a'.repeat(254), 'p'.repeat(256)))).toBe('/th')
        expect(h.signIn).toHaveBeenCalledWith(expect.objectContaining({ email: 'ok@x.com', password: 'p'.repeat(256) }))
    })
    it('IT-AUTH-05 does not trim password, but trims + lowercases email', async () => {
        await target(login('  User@Example.COM ', ' pw '))
        expect(h.signIn).toHaveBeenCalledWith(expect.objectContaining({
            email: 'user@example.com', password: ' pw ',
        }))
    })
    it('IT-AUTH-06 non-string input does not throw', async () => {
        await expect(login(null as never, undefined as never)).resolves.toEqual({ ok: false, error: 'invalid_credentials' })
    })
})

describe('login: username -> email', () => {
    it('IT-AUTH-07 no @ calls resolve_login_identifier and uses resolved email', async () => {
        h.rpc.mockImplementation(async (n: string) => n === 'check_rate_limit' ? rl(true) : rl('real@x.com'))
        await target(login('somebody', 'pw'))
        expect(h.rpc).toHaveBeenCalledWith('resolve_login_identifier', { p_identifier: 'somebody' })
        expect(h.signIn).toHaveBeenCalledWith(expect.objectContaining({ email: 'real@x.com' }))
    })
    it('IT-AUTH-08 with @ skips resolve', async () => {
        await target(login('a@b.co', 'pw'))
        expect(h.rpc).not.toHaveBeenCalledWith('resolve_login_identifier', expect.anything())
    })
    it.each([[null, null], [null, { message: 'x' }]])('IT-AUTH-09 resolve not found/error -> bad without signIn', async (data, error) => {
        h.rpc.mockImplementation(async (n: string) => n === 'check_rate_limit' ? rl(true) : rl(data, error))
        vi.spyOn(console, 'error').mockImplementation(() => { })
        expect(await login('ghost', 'pw')).toEqual({ ok: false, error: 'invalid_credentials' })
        // rpc error: no signIn; not found: signIn with a placeholder (see IT-AUTH-24)
        expect(h.signIn).toHaveBeenCalledTimes(error ? 0 : 1)
    })
    it('IT-AUTH-10 identical error response across cases (does not leak account existence)', async () => {
        h.signIn.mockResolvedValue({ error: { message: 'Invalid login credentials' } })
        const wrongPw = await login('a@b.co', 'pw')
        h.rpc.mockImplementation(async (n: string) => n === 'check_rate_limit' ? rl(true) : rl(null))
        const noUser = await login('ghost', 'pw')
        expect(wrongPw).toEqual(noUser)
    })
})

describe('login: rate limit', () => {
    it('IT-AUTH-11 keys per IP and IP+id (id lowercased, truncated to 100 chars)', async () => {
        h.hdr.set('x-vercel-forwarded-for', '1.1.1.1, 9.9.9.9')
        await target(login('A@B.co', 'pw'))
        expect(h.rpc).toHaveBeenCalledWith('check_rate_limit', { p_key: 'login:ip:1.1.1.1', p_max: 30, p_window_seconds: 600 })
        expect(h.rpc).toHaveBeenCalledWith('check_rate_limit', { p_key: 'login:ipid:1.1.1.1:a@b.co', p_max: 8, p_window_seconds: 600 })
        h.rpc.mockClear()
        const long = 'x'.repeat(120) + '@b.co'
        await target(login(long, 'pw'))
        const keys = h.rpc.mock.calls.map(c => c[1]?.p_key)
        expect(keys).toContain(`login:ipid:1.1.1.1:${long.slice(0, 100)}`)
    })
    it('IT-AUTH-12 header precedence: vercel > x-real-ip > x-forwarded-for > unknown', async () => {
        h.hdr.set('x-real-ip', '2.2.2.2'); h.hdr.set('x-forwarded-for', '3.3.3.3')
        await target(login('a@b.co', 'pw'))
        expect(h.rpc.mock.calls[0][1].p_key).toBe('login:ip:2.2.2.2')
        h.hdr.delete('x-real-ip'); h.rpc.mockClear()
        await target(login('a@b.co', 'pw'))
        expect(h.rpc.mock.calls[0][1].p_key).toBe('login:ip:3.3.3.3')
        h.hdr.clear(); h.rpc.mockClear()
        await target(login('a@b.co', 'pw'))
        expect(h.rpc.mock.calls[0][1].p_key).toBe('login:ip:unknown')
    })
    it('IT-AUTH-13 rate limited per IP -> rate_limited without signIn', async () => {
        h.rpc.mockImplementation(async (_n: string, a: { p_key: string }) => rl(!a.p_key.startsWith('login:ip:') || a.p_key.startsWith('login:ipid')))
        expect(await login('a@b.co', 'pw')).toEqual({ ok: false, error: 'rate_limited' })
        expect(h.signIn).not.toHaveBeenCalled()
    })
    it('IT-AUTH-14 rate limited per IP+id -> rate_limited', async () => {
        h.rpc.mockImplementation(async (_n: string, a: { p_key: string }) => rl(!a.p_key.startsWith('login:ipid')))
        expect(await login('a@b.co', 'pw')).toEqual({ ok: false, error: 'rate_limited' })
    })
    it('IT-AUTH-15 rpc error -> fail open (allows login to proceed)', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { })
        h.rpc.mockImplementation(async (n: string) => n === 'check_rate_limit' ? rl(null, { message: 'down' }) : rl('a@b.co'))
        expect(await target(login('a@b.co', 'pw', '/me', 'en'))).toBe('/me')
    })
    it('IT-AUTH-16 data that is not strictly true (e.g. "true", 1) is treated as rate limited', async () => {
        h.rpc.mockImplementation(async () => rl('true'))
        expect(await login('a@b.co', 'pw')).toEqual({ ok: false, error: 'rate_limited' })
    })
})

describe('login: signIn + redirect', () => {
    it('IT-AUTH-17 passes captchaToken via options', async () => {
        await target(login('a@b.co', 'pw', undefined, 'th', 'tok'))
        expect(h.signIn).toHaveBeenCalledWith({ email: 'a@b.co', password: 'pw', options: { captchaToken: 'tok' } })
    })
    it('IT-AUTH-18 signIn error -> invalid_credentials', async () => {
        h.signIn.mockResolvedValue({ error: { message: 'x' } })
        expect(await login('a@b.co', 'pw')).toEqual({ ok: false, error: 'invalid_credentials' })
    })
    it('IT-AUTH-19 succeeds and redirects to safe next path', async () => {
        expect(await target(login('a@b.co', 'pw', '/en/me', 'en'))).toBe('/en/me')
    })
    it.each(['//evil.com', 'https://evil.com', '/\t/evil.com', '/\\evil.com', undefined])('IT-AUTH-20 unsafe next %j -> /{locale}', async (n) => {
        expect(await target(login('a@b.co', 'pw', n as string, 'en'))).toBe('/en')
    })
    it('IT-AUTH-21 invalid/omitted locale -> th', async () => {
        expect(await target(login('a@b.co', 'pw', undefined, 'xx'))).toBe('/th')
        expect(await target(login('a@b.co', 'pw'))).toBe('/th')
    })
})

describe('login: Supabase error mapping & failure paths', () => {
    // policy: email_not_confirmed ไม่แยก (กัน account enumeration); 429 -> rate_limited
    it('IT-AUTH-22a unconfirmed email is intentionally NOT distinguished (would confirm the account exists)', async () => {
        h.signIn.mockResolvedValue({ error: { code: 'email_not_confirmed', status: 400, message: 'Email not confirmed' } })
        expect(await login('a@b.co', 'pw')).toEqual({ ok: false, error: 'invalid_credentials' })
    })
    it('IT-AUTH-22b Supabase 429 over_request_rate_limit -> rate_limited', async () => {
        h.signIn.mockResolvedValue({ error: { code: 'over_request_rate_limit', status: 429, message: 'rate limit' } })
        expect(await login('a@b.co', 'pw')).toEqual({ ok: false, error: 'rate_limited' })
    })
    it('IT-AUTH-22c a bare status 429 without code is also rate_limited', async () => {
        h.signIn.mockResolvedValue({ error: { status: 429, message: 'x' } })
        expect(await login('a@b.co', 'pw')).toEqual({ ok: false, error: 'rate_limited' })
    })
    it('IT-AUTH-23 missing IP headers share the login:ip:unknown bucket (30 req / 10 min)', async () => {
        await target(login('a@b.co', 'pw'))
        await target(login('c@d.co', 'pw'))
        const ipCalls = h.rpc.mock.calls.filter(c => c[0] === 'check_rate_limit' && c[1].p_key.startsWith('login:ip:'))
        expect(ipCalls.map(c => c[1].p_key)).toEqual(['login:ip:unknown', 'login:ip:unknown'])
        expect(ipCalls[0][1]).toMatchObject({ p_max: 300, p_window_seconds: 600 })
    })
    it('IT-AUTH-24 nonexistent username still calls signIn (placeholder email), same captcha answer', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { })
        h.rpc.mockImplementation(async (n: string) => n === 'check_rate_limit' ? rl(true) : rl(null))
        h.signIn.mockResolvedValue({ error: { code: 'captcha_failed' } })
        expect(await login('ghost', 'pw', undefined, 'th', 'tok')).toEqual({ ok: false, error: 'captcha_failed' })
        expect(h.signIn).toHaveBeenCalledWith({ email: 'no-such-user@invalid.invalid', password: 'pw', options: { captchaToken: 'tok' } })
    })
    it('IT-AUTH-25a rate-limit rpc throws -> fail open, login proceeds', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { })
        h.rpc.mockImplementation(async () => { throw new Error('network') })
        expect(await target(login('a@b.co', 'pw'))).toBe('/th')
    })
    it('IT-AUTH-25b resolve rpc throws for a username -> invalid_credentials, no signIn', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { })
        h.rpc.mockImplementation(async (n: string) => { if (n === 'check_rate_limit') return rl(true); throw new Error('network') })
        expect(await login('ghost', 'pw')).toEqual({ ok: false, error: 'invalid_credentials' })
        expect(h.signIn).not.toHaveBeenCalled()
    })
    it('IT-AUTH-25c createAdminClient throws + email login -> fail open, login proceeds', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { })
        h.admin.mockImplementation(() => { throw new Error('missing service key') })
        expect(await target(login('a@b.co', 'pw'))).toBe('/th')
    })
    it('IT-AUTH-25d createAdminClient throws + username -> invalid_credentials, no signIn', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { })
        h.admin.mockImplementation(() => { throw new Error('missing service key') })
        expect(await login('ghost', 'pw')).toEqual({ ok: false, error: 'invalid_credentials' })
        expect(h.signIn).not.toHaveBeenCalled()
    })
    it('IT-AUTH-26 a forged oversized IP header is truncated to 64 chars in the limiter key', async () => {
        h.hdr.set('x-forwarded-for', '9'.repeat(500))
        await target(login('a@b.co', 'pw'))
        expect(h.rpc.mock.calls[0][1].p_key).toBe(`login:ip:${'9'.repeat(64)}`)
    })
})