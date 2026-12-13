import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { needsAuth } from '@/lib/auth/access'
import { config, middleware } from './middleware'

vi.mock('@supabase/ssr', () => ({ createServerClient: vi.fn() }))
// Which paths are protected is tested with access.ts; here needsAuth is scripted.
vi.mock('@/lib/auth/access', () => ({ needsAuth: vi.fn() }))

const ORIGIN = 'https://logify.test'
const SESSION = 'sb-abc-auth-token=old'
const request = (path: string, headers: Record<string, string> = {}) => new NextRequest(`${ORIGIN}${path}`, { headers })
const location = (res: Response) => new URL(res.headers.get('location')!)
const passedThrough = (res: Response) => {
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.get('x-middleware-next')).toBe('1')
}

type Cookies = { setAll: (list: { name: string; value: string; options: object }[]) => void }
/** Scripts Supabase Auth. `refresh` is written through setAll, as a token refresh would. */
function auth({ user = null, refresh, error = null, throws }: {
    user?: { id: string } | null; refresh?: string; error?: object | null; throws?: Error
} = {}) {
    vi.mocked(createServerClient).mockImplementation(((_url: string, _key: string, opts: { cookies: Cookies }) => ({
        auth: {
            getUser: async () => {
                if (throws) throw throws
                if (refresh !== undefined) {
                    opts.cookies.setAll([{ name: 'sb-abc-auth-token', value: refresh, options: { path: '/', httpOnly: true } }])
                }
                return { data: { user }, error }
            },
        },
    })) as never)
}

beforeEach(() => {
    vi.mocked(createServerClient).mockReset()
    vi.mocked(needsAuth).mockReset().mockReturnValue(false)
    auth()
})

describe('locale redirect', () => {
    it.each([
        ['/', {}, '/th'],
        ['/', { 'accept-language': 'en-US,en;q=0.9' }, '/en'],
        ['/', { 'accept-language': 'EN' }, '/en'],
        ['/', { 'accept-language': 'th-TH,en;q=0.8' }, '/th'],
        ['/', { 'accept-language': 'fr-FR' }, '/th'],
        ['/', { cookie: 'locale=th', 'accept-language': 'en' }, '/th'],
        ['/', { cookie: 'locale=en', 'accept-language': 'th' }, '/en'],
        ['/', { cookie: 'locale=xx', 'accept-language': 'en' }, '/en'],
        ['/write', {}, '/th/write'],
        ['/xx/foo', {}, '/th/xx/foo'],
        ['/english', {}, '/th/english'],
    ] as [string, Record<string, string>, string][])('IT-MW-01 %s with %j goes to %s', async (path, headers, target) => {
        const res = await middleware(request(path, headers))
        expect(res.status).toBe(307)
        expect(location(res).pathname).toBe(target)
    })

    it('IT-MW-12 keeps the query string', async () => {
        const res = await middleware(request('/write?x=1&q=%E0%B8%81'))
        expect(location(res).search).toBe('?x=1&q=%E0%B8%81')
    })

    it('IT-MW-01b redirects before asking Supabase anything', async () => {
        await middleware(request('/write', { cookie: SESSION }))
        expect(createServerClient).not.toHaveBeenCalled()
        expect(needsAuth).not.toHaveBeenCalled()
    })

    it.each(['/th', '/en', '/en/login', '/th/a/%E0%B8%81'])('IT-MW-03 does not redirect %s again', async (path) => {
        passedThrough(await middleware(request(path)))
    })

    // F-NEW-09 (P3): only the FIRST Accept-Language tag is looked at, so a Thai-less browser that prefers
    // "fr, en" gets Thai. q-values are ignored too ("en;q=0.1, th" -> en).
    it('IT-MW-01c (F-NEW-09) picks en for "fr-FR,fr;q=0.9,en;q=0.8" (first SUPPORTED language wins)', async () => {
        const res = await middleware(request('/', { 'accept-language': 'fr-FR,fr;q=0.9,en;q=0.8' }))
        expect(location(res).pathname).toBe('/en')
    })
})

describe('session', () => {
    it.each(['', 'locale=th', 'other-auth-token=1', 'sb-abc=1'])(
        'IT-MW-13 does not call Supabase for the cookie header %j', async (cookie) => {
            await middleware(request('/th', cookie ? { cookie } : {}))
            expect(createServerClient).not.toHaveBeenCalled()
        })

    it.each([SESSION, 'sb-abc-auth-token.0=a; sb-abc-auth-token.1=b'])(
        'IT-MW-13b checks the user when the cookie is %s', async (cookie) => {
            await middleware(request('/th', { cookie }))
            expect(createServerClient).toHaveBeenCalledTimes(1)
        })

    it('IT-MW-10 sets the refreshed cookie on the response', async () => {
        auth({ user: { id: 'u1' }, refresh: 'new' })
        const res = await middleware(request('/th', { cookie: SESSION }))
        expect(res.cookies.get('sb-abc-auth-token')).toMatchObject({ value: 'new', httpOnly: true })
    })

    it('IT-MW-10b forwards the refreshed cookie to the page being rendered', async () => {
        auth({ user: { id: 'u1' }, refresh: 'new' })
        const res = await middleware(request('/th', { cookie: SESSION }))
        expect(res.headers.get('x-middleware-request-cookie')).toContain('sb-abc-auth-token=new')
    })

    it('IT-MW-10c keeps a cleared cookie when redirecting to login', async () => {
        vi.mocked(needsAuth).mockReturnValue(true)
        auth({ refresh: '' })
        const res = await middleware(request('/th/write', { cookie: SESSION }))
        expect(location(res).pathname).toBe('/th/login')
        expect(res.cookies.get('sb-abc-auth-token')).toMatchObject({ value: '', httpOnly: true })
    })

    // F-NEW-10: @supabase/ssr 0.5.x does not hand setAll a headers argument (newer versions do), so middleware.ts sets
    // Cache-Control itself whenever Supabase writes a cookie. These tests pin that behaviour independent of the library version.
    it('IT-MW-10d (F-NEW-10) a response that carries a refreshed cookie is not cacheable', async () => {
        auth({ user: { id: 'u1' }, refresh: 'new' })
        const res = await middleware(request('/th', { cookie: SESSION }))
        expect(res.headers.get('Cache-Control')).toMatch(/no-store/)
        expect(res.headers.get('Cache-Control')).toMatch(/private/)
    })

    it('IT-MW-10e the redirect to login keeps the no-store header together with the cleared cookie', async () => {
        vi.mocked(needsAuth).mockReturnValue(true)
        auth({ refresh: '' })
        const res = await middleware(request('/th/write', { cookie: SESSION }))
        expect(location(res).pathname).toBe('/th/login')
        expect(res.headers.get('Cache-Control')).toMatch(/no-store/)
    })

    it('IT-MW-10f a response where no cookie was written gets no Cache-Control from the middleware', async () => {
        auth({ user: { id: 'u1' } })
        const res = await middleware(request('/th', { cookie: SESSION }))
        expect(res.headers.get('Cache-Control')).toBeNull()
    })
})

describe('access control', () => {
    it.each([
        ['/th', ''], ['/en/write', 'write'], ['/th/articles/42/edit', 'articles/42/edit'],
    ])('IT-MW-14 asks needsAuth about %s as %j', async (path, rest) => {
        await middleware(request(path))
        expect(needsAuth).toHaveBeenCalledWith(rest)
    })

    it.each(['/th/write', '/en/settings/plan?tab=%E0%B8%81&x=a%26b'])(
        'IT-MW-06 sends a guest from %s to login and remembers the page', async (path) => {
            vi.mocked(needsAuth).mockReturnValue(true)
            const res = await middleware(request(path))
            const url = location(res)
            expect(url.origin).toBe(ORIGIN)
            expect(url.pathname).toBe(`/${path.split('/')[1]}/login`)
            expect([...url.searchParams.keys()]).toEqual(['next'])
            expect(url.searchParams.get('next')).toBe(path)
        })

    it('IT-MW-06b lets a signed-in user open a protected page', async () => {
        vi.mocked(needsAuth).mockReturnValue(true)
        auth({ user: { id: 'u1' } })
        passedThrough(await middleware(request('/th/write', { cookie: SESSION })))
    })

    it('IT-MW-11 treats an auth error as signed out on a protected page', async () => {
        vi.mocked(needsAuth).mockReturnValue(true)
        auth({ error: { message: 'unreachable' } })
        const res = await middleware(request('/th/write', { cookie: SESSION }))
        expect(location(res).pathname).toBe('/th/login')
    })

    it('IT-MW-11b keeps a public page open on an auth error', async () => {
        auth({ error: { message: 'unreachable' } })
        passedThrough(await middleware(request('/th', { cookie: SESSION })))
    })

    // GAP F-07: getUser() is not wrapped, so an exception takes public pages down too.
    it('IT-MW-11c keeps a public page open when getUser throws', async () => {
        auth({ throws: new Error('network') })
        passedThrough(await middleware(request('/th', { cookie: SESSION })))
    })

    // Plan §8.1 rows 07/08 describe behaviour this middleware does NOT have (by design, see access.ts header):
    // it never redirects a signed-in user away from /login, and never checks role. Decide, then replace the todo.
})

describe('matcher', () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`)

    it.each(['/', '/th', '/th/login', '/en/write', '/write', '/th/a/%E0%B8%81', '/th/admin/reports'])(
        'IT-MW-05 runs on %s', (path) => {
            expect(matcher.test(path)).toBe(true)
        })

    it.each([
        '/_next/static/chunk', '/api/stripe/webhook', '/api/cron/dispatch-push', '/auth/callback',
        '/.well-known/x', '/favicon.ico', '/logo.svg', '/favicon/icon-dark.png',
    ])('IT-MW-05b skips %s', (path) => {
        expect(matcher.test(path)).toBe(false)
    })

    // F-NEW-08 (fixed): only known static extensions at the END of the path are skipped.
    for (const path of ['/th/articles/a.b/edit', '/th/books/v1.2/edit', '/en/drafts/x.y']) {
        it(`IT-MW-05c (F-NEW-08) runs on the protected path ${path} even when a segment contains a dot`, () => {
            expect(matcher.test(path)).toBe(true)
        })
    }
})