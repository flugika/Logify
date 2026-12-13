// วางที่ apps/web/src/app/api/article-view/route.test.ts  (ยังไม่ได้รันใน repo จริง)
import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn(), uid: vi.fn(), actor: vi.fn(), rate: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: m.rpc }) }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: m.uid }))
vi.mock('@/features/articles/lib/share/share-actor', () => ({ actorKey: m.actor, rateHit: m.rate }))

import * as route from './route'

const ID = '3f2b8c1e-0a4d-4e6f-9b1a-2c3d4e5f6a7b'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const post = (body: unknown, ua: string | null = UA, raw?: string) =>
    route.POST(new Request('http://t/api/article-view', {
        method: 'POST', headers: ua ? { 'user-agent': ua } : {}, body: raw ?? JSON.stringify(body),
    }))
const ok = { id: ID, d: 5000, s: 80 }

beforeEach(() => {
    vi.restoreAllMocks()
    m.rpc.mockReset().mockResolvedValue({ error: null })
    m.uid.mockReset().mockResolvedValue('user-1')
    m.actor.mockReset().mockResolvedValue('actor-1')
    m.rate.mockReset().mockResolvedValue(false)
})

describe('POST /api/article-view', () => {
    it('IT-VIEW-01 succeeds: 204 with empty body and calls record_view_svc with expected args', async () => {
        const res = await post(ok)
        expect(res.status).toBe(204)
        expect(await res.text()).toBe('')
        expect(m.rate).toHaveBeenCalledWith('view', 'actor-1')
        expect(m.rpc).toHaveBeenCalledWith('record_view_svc', {
            p_user: 'user-1', p_article_id: ID, p_actor: 'actor-1', p_dwell_ms: 5000, p_scroll_pct: 80,
        })
    })
    it('IT-VIEW-02 guest -> p_user = null; uppercase UUID allowed', async () => {
        m.uid.mockResolvedValue(null)
        await post({ ...ok, id: ID.toUpperCase() })
        expect(m.rpc.mock.calls[0][1]).toMatchObject({ p_user: null, p_article_id: ID.toUpperCase() })
    })
    it.each([
        [-5, 0, 0, 0], [0, 0, 0, 0], [1234.6, 49.5, 1235, 50], [2_000_000, 150, 1_800_000, 100], [1_800_000, 100, 1_800_000, 100],
    ])('IT-VIEW-03 clamp d=%s s=%s -> %s,%s', async (d, s, wd, ws) => {
        await post({ id: ID, d, s })
        expect(m.rpc.mock.calls[0][1]).toMatchObject({ p_dwell_ms: wd, p_scroll_pct: ws })
    })

    describe('ไม่นับ (ตอบ 204 เหมือนเดิม ไม่บอกผล)', () => {
        const noCount = async (res: Response) => {
            expect(res.status).toBe(204)
            expect(m.rpc).not.toHaveBeenCalled()
        }
        it('IT-VIEW-04 missing User-Agent', async () => noCount(await post(ok, null)))
        it.each([
            'Googlebot/2.1', 'curl/8.4.0', 'facebookexternalhit/1.1', 'Mozilla/5.0 HeadlessChrome/120', 'Chrome-Lighthouse',
            'python-requests/2.31', 'Slackbot-LinkExpanding 1.0', 'WhatsApp link preview', 'Go-http-client/2.0',
        ])('IT-VIEW-05 bot %s skips actorKey/DB', async (ua) => {
            await noCount(await post(ok, ua))
            expect(m.actor).not.toHaveBeenCalled()
        })
        it.each([
            ['invalid JSON body', '{'], ['empty', ''], ['null', 'null'], ['array', '[]'], ['string', '"x"'], ['number', '123'],
        ])('IT-VIEW-06 %s', async (_n, raw) => noCount(await post(null, UA, raw)))
        it.each([
            ['non-UUID id', { ...ok, id: 'abc' }], ['trailing char on id', { ...ok, id: ID + 'x' }], ['empty id', { ...ok, id: '' }],
            ['numeric id', { ...ok, id: 123 }], ['null id', { ...ok, id: null }],
            ['string d', { ...ok, d: '5' }], ['null d', { ...ok, d: null }], ['boolean s', { ...ok, s: true }],
            ['missing s', { id: ID, d: 1 }], ['missing d', { id: ID, s: 1 }],
        ])('IT-VIEW-07 %s', async (_n, b) => noCount(await post(b)))
        it('IT-VIEW-08 overflowing number (1e999 = Infinity) is rejected', async () =>
            noCount(await post(null, UA, `{"id":"${ID}","d":1e999,"s":1}`)))
        it('IT-VIEW-09 body size boundary: 300 chars passes, 301 ignored', async () => {
            const sized = (n: number) => {
                const base = JSON.stringify({ ...ok, x: '' })
                return JSON.stringify({ ...ok, x: 'a'.repeat(n - base.length) })
            }
            expect(sized(300)).toHaveLength(300)
            await post(null, UA, sized(300))
            expect(m.rpc).toHaveBeenCalledTimes(1)
            m.rpc.mockClear()
            await noCount(await post(null, UA, sized(301)))
        })
        it('IT-VIEW-10 rate limit exceeded -> skips getCurrentUserId/DB', async () => {
            m.rate.mockResolvedValue(true)
            await noCount(await post(ok))
            expect(m.uid).not.toHaveBeenCalled()
        })
    })

    it.each([
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
        'Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0',
    ])('IT-VIEW-11 real browsers are counted', async (ua) => {
        await post(ok, ua)
        expect(m.rpc).toHaveBeenCalledTimes(1)
    })
    it('IT-VIEW-12 (F-27) mobile UA containing "bot" in model name (CUBOT) is counted', async () => {
        await post(ok, 'Mozilla/5.0 (Linux; Android 11; CUBOT_X30) AppleWebKit/537.36 Chrome/110 Mobile Safari/537.36')
        expect(m.rpc).toHaveBeenCalledTimes(1)
    })
    it.each([
        'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
        'Mozilla/5.0 (compatible; AhrefsBot/7.0)',
        'Mozilla/5.0 (compatible; Googlebot/2.1)',
    ])('IT-VIEW-12b real bot %s is still skipped after the CUBOT fix', async (ua) => {
        expect((await post(ok, ua)).status).toBe(204)
        expect(m.rpc).not.toHaveBeenCalled()
    })

    it('IT-VIEW-13 rpc returns error -> logs and still returns 204', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => { })
        m.rpc.mockResolvedValue({ error: { message: 'boom' } })
        expect((await post(ok)).status).toBe(204)
        expect(spy).toHaveBeenCalledWith('[record_view]', 'boom')
    })
    it('IT-VIEW-14 exports only POST (Next returns 405 for other methods)', () => {
        const r = route as unknown as Record<string, unknown>
        for (const k of ['GET', 'PUT', 'PATCH', 'DELETE']) expect(r[k]).toBeUndefined()
    })
    it('IT-VIEW-15 (F-26) rpc throw/reject -> 204 and logs', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => { })
        m.rpc.mockRejectedValue(new Error('network'))
        expect((await post(ok)).status).toBe(204)
        expect(m.rpc).toHaveBeenCalledTimes(1)      // พิสูจน์ว่าไปถึง rpc จริง
        expect(spy).toHaveBeenCalled()
    })
    it('IT-VIEW-16 (F-26) getCurrentUserId reject -> 204, no DB write', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => { })
        m.uid.mockRejectedValue(new Error('auth down'))
        expect((await post(ok)).status).toBe(204)
        expect(m.rpc).not.toHaveBeenCalled()
        expect(spy).toHaveBeenCalled()
    })
    it('IT-VIEW-17 oversized content-length is rejected without reading the body', async () => {
        const req = new Request('http://t/api/article-view', {
            method: 'POST', headers: { 'user-agent': UA, 'content-length': '1000000' }, body: '{}',
        })
        const read = vi.spyOn(req, 'text')
        expect((await route.POST(req)).status).toBe(204)
        expect(read).not.toHaveBeenCalled()
    })
    it.each([
        ['actorKey', () => m.actor.mockRejectedValue(new Error('x'))],
        ['rateHit', () => m.rate.mockRejectedValue(new Error('x'))],
    ])('IT-VIEW-18 %s reject -> 204, no DB write', async (_n, arm) => {
        vi.spyOn(console, 'error').mockImplementation(() => { })
        arm()
        expect((await post(ok)).status).toBe(204)
        expect(m.rpc).not.toHaveBeenCalled()
    })
})