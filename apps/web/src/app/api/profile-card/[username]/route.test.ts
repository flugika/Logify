// apps/web/src/app/api/profile-card/[username]/route.test.ts   P1   IT-PCARD-01..06 (OGC-PROF-01/03/04 route part)
// renderShareCard (satori) is the boundary here; its own rendering is OGC-PROF-02/05..10 (needs next/og + fonts).
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

 
const h = vi.hoisted(() => ({ render: vi.fn(), rate: vi.fn() }))
vi.mock('@/features/articles/lib/share/share-actor', () => ({ rateHit: h.rate }))
vi.mock('@/features/profile/lib/share-card', () => ({
    renderShareCard: h.render,
    // same contract as the real one (share-card.tsx): the 6 known kinds only
    isCardKind: (v: string | null) => !!v && ['og', 'square', 'p45', 'p34', 'story', 'l43'].includes(v),
}))

const call = (username: string, qs = '') =>
    GET(new NextRequest(`http://localhost/api/profile-card/${encodeURIComponent(username)}${qs}`), { params: Promise.resolve({ username }) })
const png = () => new Response('PNGDATA', { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=60, s-maxage=3600' } })

beforeEach(() => {
    h.render.mockReset(); h.render.mockImplementation(async () => png())
    h.rate.mockReset(); h.rate.mockResolvedValue(null)
})

describe('GET /api/profile-card/[username]', () => {
    it.each(['ab', 'Alice', 'a-b', 'a b', 'x'.repeat(21), 'ไทยไทย', '..', '__proto__x!'])(
        'IT-PCARD-01 username %j fails the format check -> 404 and nothing is rendered', async (u) => {
            const r = await call(u)
            expect(r.status).toBe(404)
            expect(h.render).not.toHaveBeenCalled()
        })

    it.each(['abc', 'a_b_c', 'user_123', 'x'.repeat(20)])('IT-PCARD-02 username %j (3..20, a-z0-9_) is accepted', async (u) => {
        expect((await call(u)).status).toBe(200)
        expect(h.render).toHaveBeenCalledWith(u, 'th', 'square')
    })

    it.each([['og'], ['square'], ['p45'], ['p34'], ['story'], ['l43']])('IT-PCARD-03 kind %s is passed through', async (k) => {
        await call('alice', `?kind=${k}`)
        expect(h.render).toHaveBeenCalledWith('alice', 'th', k)
    })
    it.each([[''], ['huge'], ['__proto__'], ['toString'], ['SQUARE']])('IT-PCARD-03 unknown kind %j falls back to square (never reaches the layout table)', async (k) => {
        await call('alice', `?kind=${encodeURIComponent(k)}`)
        expect(h.render).toHaveBeenCalledWith('alice', 'th', 'square')
    })

    it.each([['en', 'en'], ['th', 'th'], ['EN', 'th'], ['fr', 'th'], ['', 'th']])('IT-PCARD-04 locale %j -> %s', async (l, want) => {
        await call('alice', `?locale=${l}`)
        expect(h.render).toHaveBeenCalledWith('alice', want, 'square')
    })

    it('IT-PCARD-05 unknown / deleted user (renderer returns null) -> 404', async () => {
        h.render.mockResolvedValue(null)
        const r = await call('ghost')
        expect(r.status).toBe(404)
        expect(r.headers.get('content-type')).not.toMatch(/image/)
    })

    it('IT-PCARD-06 inline by default (renderer response untouched); dl=1 adds attachment name and keeps type + cache headers', async () => {
        const inline = png(); h.render.mockResolvedValue(inline)
        expect(await call('alice')).toBe(inline)
        const dl = await call('alice', '?kind=story&dl=1')
        expect(dl.headers.get('content-disposition')).toBe('attachment; filename="logify-alice-story.png"')
        expect(dl.headers.get('content-type')).toBe('image/png')
        expect(dl.headers.get('cache-control')).toBe('public, max-age=60, s-maxage=3600')
        expect(await dl.text()).toBe('PNGDATA')
        expect(inline.headers.get('content-disposition')).toBeNull()
        expect((await call('alice', '?dl=0')).headers.get('content-disposition')).toBeNull()
    })

    it('IT-PCARD-07 renderer failure propagates as an exception (no catch): a 500 from Next, nothing cached by this handler', async () => {
        h.render.mockRejectedValue(new Error('satori failed'))
        await expect(call('alice')).rejects.toThrow('satori failed')
    })

    // F-B5-05: article-card rate-limits its satori renders; this route has no limiter and `?n=random` skips the CDN cache
    it('IT-PCARD-08 rate limited -> 429 before rendering; scope follows the request', async () => {
        h.rate.mockResolvedValue(5)
        const r = await call('alice', '?n=random')
        expect(r.status).toBe(429); expect(r.headers.get('retry-after')).toBe('5'); expect(r.headers.get('cache-control')).toBe('no-store')
        expect(h.render).not.toHaveBeenCalled()
        for (const [qs, scope] of [['', 'preview'], ['?kind=og', 'og'], ['?dl=1', 'download']]) {
            await call('alice', qs)
            expect(h.rate).toHaveBeenLastCalledWith(scope)
        }
    })
})
