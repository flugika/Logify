// apps/web/src/app/favicon.ico/route.test.ts   IT-FAV (P3)
// Written WITHOUT seeing route.ts, from its described behaviour. Check the icon paths (taken from ThemeFavicon.tsx).
// The cookie is provided both on the request and through next/headers, so either way of reading it works.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ theme: undefined as string | undefined }))
vi.mock('next/headers', () => ({
    cookies: async () => ({ get: (n: string) => (n === 'theme' && h.theme !== undefined ? { name: n, value: h.theme } : undefined) }),
}))

import { GET } from './route'

const call = async (theme?: string, url = 'https://logify.test/favicon.ico') => {
    h.theme = theme
    const req = new NextRequest(url, theme === undefined ? undefined : { headers: { cookie: `theme=${theme}` } })
    return (GET as (r: NextRequest) => Response | Promise<Response>)(req)
}
const target = (r: Response) => new URL(r.headers.get('location')!)

beforeEach(() => { h.theme = undefined })

describe('GET /favicon.ico', () => {
    it('IT-FAV-01 theme=dark -> dark icon', async () => {
        expect(target(await call('dark')).pathname).toBe('/favicon/icon-dark.png')
    })
    // 'system' is a real cookie value (ThemeToggle.tsx): the server cannot know the OS scheme, so light (F-NEW-47)
    it.each([undefined, 'light', 'system', 'DARK', '', 'x'])('IT-FAV-02 theme=%j -> light icon', async (t) => {
        expect(target(await call(t)).pathname).toBe('/favicon/icon-light.png')
    })
    it('IT-FAV-03 redirects with 307', async () => {
        expect((await call()).status).toBe(307)
    })
    it('IT-FAV-04 is not cached (the answer depends on a cookie)', async () => {
        expect((await call('dark')).headers.get('cache-control')).toContain('no-store')
    })
    it.each(['https://logify.test', 'http://localhost:3000'])('IT-FAV-05 stays on the request origin %s', async (o) => {
        expect(target(await call('dark', `${o}/favicon.ico?v=1`)).origin).toBe(o)
    })
})
