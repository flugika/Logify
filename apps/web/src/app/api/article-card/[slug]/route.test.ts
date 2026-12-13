// apps/web/src/app/api/article-card/[slug]/route.test.ts   P0/P1   IT-ACARD-01..14
// The route is an orchestrator, so every collaborator is faked (share-options/-sign/-links/-actor/-entitlement and the renderer).
// The fakes encode only what this route relies on; their own behaviour is covered by the share-*.test.ts files.
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({
    render: vi.fn(), ent: vi.fn(), verify: vi.fn(), link: vi.fn(), rate: vi.fn(),
}))
vi.mock('@/features/articles/components/article-card', () => ({ renderArticleCard: h.render }))
vi.mock('@/features/articles/lib/share/share-entitlement', () => ({ getShareEntitlements: h.ent }))
vi.mock('@/features/articles/lib/share/share-sign', () => ({ verifyCard: h.verify }))
vi.mock('@/features/articles/lib/share/share-links', () => ({ resolveShareLink: h.link }))
vi.mock('@/features/articles/lib/share/share-actor', () => ({ rateHit: h.rate }))
// fake option model: ?kind=&layout=&plus=bg,layouts,multi
vi.mock('@/features/articles/lib/share/share-options', () => {
    const parseOptions = (sp: URLSearchParams) => ({ kind: sp.get('kind') ?? 'square', layout: sp.get('layout') ?? 'quote', plus: (sp.get('plus') ?? '').split(',').filter(Boolean) })
    return {
        parseOptions,
        ogOptions: (o: any) => ({ ...o, kind: 'og' }),
        plusUsed: (o: any) => ({ customBg: o.plus.includes('bg'), layouts: o.plus.includes('layouts'), multi: o.plus.includes('multi') }),
        anyPlus: (u: any) => Object.values(u).some(Boolean),
        stripPlus: (o: any) => ({ ...o, plus: [] }),
    }
})

const FREE = { customBg: false, layouts: false, multi: false, hd: false }
const PLUS = { customBg: true, layouts: true, multi: true, hd: true }
const get = (slug: string, qs = '') => GET(new NextRequest(`http://localhost/api/article-card/x${qs}`), { params: Promise.resolve({ slug }) })
const okRender = () => ({ res: new Response('PNG', { headers: { 'Content-Type': 'image/png' } }) })
const optsOf = (call = 0) => h.render.mock.calls[call][1]

beforeEach(() => {
    for (const f of Object.values(h)) f.mockReset()
    h.render.mockImplementation(async () => okRender())
    h.ent.mockResolvedValue(FREE); h.verify.mockReturnValue(false); h.link.mockResolvedValue(null); h.rate.mockResolvedValue(null)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => { vi.unstubAllEnvs() })

describe('GET /api/article-card/[slug]', () => {
    it.each([['a/b'], ['a\\b'], ['a b'], [''], ['x'.repeat(201)]])('IT-ACARD-01 bad slug %j -> 400 before any lookup', async (slug) => {
        const r = await get(slug)
        expect(r.status).toBe(400); expect(await r.text()).toBe('bad slug')
        expect(h.render).not.toHaveBeenCalled(); expect(h.rate).not.toHaveBeenCalled()
    })

    it('IT-ACARD-02 slug is normalised to NFC before render / link lookup / signature check; Thai slugs pass', async () => {
        await get('cafe\u0301')
        expect(h.render.mock.calls[0][0]).toBe('caf\u00e9')
        await get('เรื่อง-ทดสอบ'); expect(h.render.mock.calls[1][0]).toBe('เรื่อง-ทดสอบ')
        h.link.mockResolvedValue({ query: 'kind=og', sig: null })
        await get('cafe\u0301', '?c=abc')
        expect(h.link).toHaveBeenCalledWith('abc', 'caf\u00e9')
        vi.stubEnv('NODE_ENV', 'production'); h.link.mockResolvedValue({ query: 'plus=bg', sig: 'S' }); h.verify.mockReturnValue(true)
        await get('cafe\u0301', '?c=abc')
        expect(h.verify.mock.calls[0][0]).toBe('caf\u00e9')
    })

    describe('short link (?c=)', () => {
        it('IT-ACARD-03 unknown code -> 404 link_not_found', async () => {
            const r = await get('s', '?c=nope')
            expect(r.status).toBe(404); expect(await r.text()).toBe('link_not_found')
            expect(h.render).not.toHaveBeenCalled()
        })
        it('IT-ACARD-04 options come only from the stored query (URL options are ignored); always the og scope + og layout', async () => {
            h.link.mockResolvedValue({ query: 'kind=story&layout=chat', sig: null })
            await get('s', '?c=ok&kind=square&plus=bg')
            expect(optsOf()).toMatchObject({ kind: 'og', layout: 'chat', plus: [] })
            expect(h.rate).toHaveBeenCalledWith('og')
            expect(h.ent).not.toHaveBeenCalled()
        })
    })

    describe('Plus features', () => {
        it('IT-ACARD-05 og preview with Plus options and no valid signature is downgraded to the free look (not a 403, not a broken image)', async () => {
            h.link.mockResolvedValue({ query: 'plus=bg,layouts', sig: 'bad' }); h.verify.mockReturnValue(false)
            const r = await get('s', '?c=ok')
            expect(r.status).toBe(200)
            expect(optsOf().plus).toEqual([])
            expect(h.ent).not.toHaveBeenCalled()
        })
        it('IT-ACARD-06 og preview with a valid signature keeps the Plus options (crawlers are anonymous)', async () => {
            h.link.mockResolvedValue({ query: 'plus=bg', sig: 'good' }); h.verify.mockReturnValue(true)
            await get('s', '?c=ok')
            expect(optsOf().plus).toEqual(['bg'])
            expect(h.verify.mock.calls[0][2]).toBe('good')
        })
        it('IT-ACARD-07 in-app preview/download with a Plus option: live entitlement; missing -> 403 plus_required and the rate limit is not charged', async () => {
            for (const p of ['bg', 'layouts', 'multi']) {
                h.rate.mockClear(); h.ent.mockResolvedValue({ ...PLUS, [p === 'bg' ? 'customBg' : p]: false })
                const r = await get('s', `?plus=${p}`)
                expect(r.status, p).toBe(403); expect(await r.text()).toBe('plus_required')
                expect(h.rate).not.toHaveBeenCalled(); expect(h.render).not.toHaveBeenCalled()
            }
        })
        it('IT-ACARD-08 entitled user: 200, private/no-store; hd=1 renders at 2x and needs the hd entitlement', async () => {
            h.ent.mockResolvedValue(PLUS)
            const r = await get('s', '?plus=bg')
            expect(r.status).toBe(200); expect(r.headers.get('cache-control')).toBe('private, no-store')
            const hd = await get('s', '?hd=1')
            expect(h.render.mock.calls.at(-1)![2]).toEqual({ scale: 2 }); expect(hd.headers.get('cache-control')).toBe('private, no-store')
            expect(h.rate).toHaveBeenLastCalledWith('hd')
            h.ent.mockResolvedValue({ ...PLUS, hd: false })
            expect((await get('s', '?hd=1')).status).toBe(403)
        })
        it('IT-ACARD-09 free options never touch the entitlement lookup; scopes: preview / download', async () => {
            await get('s'); expect(h.ent).not.toHaveBeenCalled(); expect(h.rate).toHaveBeenLastCalledWith('preview')
            await get('s', '?dl=1'); expect(h.rate).toHaveBeenLastCalledWith('download')
            expect(h.render.mock.calls[0][2]).toEqual({ scale: 1 })
        })
    })

    it('IT-ACARD-10 rate limited -> 429 + Retry-After + no-store, nothing rendered', async () => {
        h.rate.mockResolvedValue(7)
        const r = await get('s')
        expect(r.status).toBe(429); expect(r.headers.get('retry-after')).toBe('7'); expect(r.headers.get('cache-control')).toBe('no-store')
        expect(h.render).not.toHaveBeenCalled()
    })

    it('IT-ACARD-11 render crash -> 500 render_failed, no detail leaked, never cached, logged', async () => {
        h.render.mockRejectedValue(new Error('font /srv/secret/path missing'))
        const r = await get('s')
        expect(r.status).toBe(500); expect(await r.text()).toBe('render_failed'); expect(r.headers.get('cache-control')).toBe('no-store')
        expect(console.error).toHaveBeenCalled()
    })

    it.each([['not_found', 404], ['bad_range', 400], ['too_long', 422], ['stale', 409]])('IT-ACARD-12 renderer error %s -> %i', async (error, status) => {
        h.render.mockResolvedValue({ error })
        const r = await get('s')
        expect(r.status).toBe(status); expect(await r.text()).toBe(error)
    })
    it('IT-ACARD-12 og too_long falls back once to the quote layout; a quote layout is not retried', async () => {
        h.link.mockResolvedValue({ query: 'layout=chat', sig: null })
        h.render.mockResolvedValueOnce({ error: 'too_long' }).mockResolvedValueOnce(okRender())
        const r = await get('s', '?c=ok')
        expect(r.status).toBe(200); expect(h.render).toHaveBeenCalledTimes(2); expect(optsOf(1).layout).toBe('quote')
        h.render.mockReset(); h.render.mockResolvedValue({ error: 'too_long' })
        h.link.mockResolvedValue({ query: 'layout=quote', sig: null })
        expect((await get('s', '?c=ok')).status).toBe(422); expect(h.render).toHaveBeenCalledTimes(1)
    })
    it('IT-ACARD-12b an error code the route does not know is still an error status (today ERR[...] is undefined -> HTTP 200 with the code as body)', async () => {
        h.render.mockResolvedValue({ error: 'weird' })
        expect((await get('s')).status).toBeGreaterThanOrEqual(400)
    })

    describe('IT-ACARD-13 cache headers', () => {
        it('og preview in production: long public cache; in dev: untouched', async () => {
            h.link.mockResolvedValue({ query: 'kind=og', sig: null })
            vi.stubEnv('NODE_ENV', 'production')
            expect((await get('s', '?c=ok')).headers.get('cache-control')).toBe('public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400')
            vi.stubEnv('NODE_ENV', 'development')
            expect((await get('s', '?c=ok')).headers.get('cache-control')).toBeNull()
        })
        it('a downgraded (stripped) og card is cached like a free card, not private', async () => {
            vi.stubEnv('NODE_ENV', 'production')
            h.link.mockResolvedValue({ query: 'plus=bg', sig: 'bad' })
            expect((await get('s', '?c=ok')).headers.get('cache-control')).toContain('s-maxage=86400')
        })
    })

    describe('IT-ACARD-14 download file name', () => {
        it('ASCII fallback + RFC 5987 UTF-8 name; unsafe characters become "-"; @2x for hd', async () => {
            h.ent.mockResolvedValue(PLUS)
            const r = await get('เรื่อง-ทดสอบ', '?dl=1&kind=story')
            const cd = r.headers.get('content-disposition')!
            expect(cd).toMatch(/^attachment; filename="[\x20-\x7E]+"; filename\*=UTF-8''/)
            expect(decodeURIComponent(cd.split("filename*=UTF-8''")[1])).toBe('logify-เรื่อง-ทดสอบ-story.png')
            const bad = (await get('a"b;c', '?dl=1')).headers.get('content-disposition')!
            expect(bad).toContain('filename="logify-a-b-c-square.png"')
            const hd = (await get('s', '?dl=1&hd=1')).headers.get('content-disposition')!
            expect(hd).toContain('-square@2x.png')
            expect((await get('s')).headers.get('content-disposition')).toBeNull()
        })
    })

    // F-B5-06: the DB lookup (?c=) and the entitlement lookup run before the rate limiter
    it('IT-ACARD-15 ?c= is rate limited before the DB lookup, and charged once', async () => {
        h.rate.mockResolvedValue(9)
        const r = await get('s', '?c=any')
        expect(r.status).toBe(429); expect(r.headers.get('retry-after')).toBe('9')
        expect(h.link).not.toHaveBeenCalled(); expect(h.render).not.toHaveBeenCalled()
        h.rate.mockReset(); h.rate.mockResolvedValue(null)
        h.link.mockResolvedValue({ query: 'kind=og', sig: null })
        await get('s', '?c=ok')
        expect(h.rate).toHaveBeenCalledTimes(1); expect(h.rate).toHaveBeenCalledWith('og')
    })
})