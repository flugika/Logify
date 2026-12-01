// apps/web/src/features/support/lib/actions.test.ts   P1   IT-SUP-01..14 (plan 15.2)
// Not run against the real toolchain yet (written from source). it.fails = code differs from the rule in the title -> docs/test-findings-batch5.md
import { createHash } from 'node:crypto'
import { headers } from 'next/headers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { submitSupport } from './actions'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, getAuthUser: vi.fn() }))
vi.mock('@/lib/auth/session', () => ({ getAuthUser: h.getAuthUser }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => h.sb.client }))

let sb: SupabaseMock
const ENV = { salt: process.env.SUPPORT_HASH_SALT, key: process.env.SUPABASE_SERVICE_ROLE_KEY }
const RPC = 'rpc:support_submit_svc'

const valid = (o: Record<string, unknown> = {}) =>
    ({ kind: 'bug', subject: 'Login broken', body: 'Cannot log in since yesterday', locale: 'th', attach: false, ...o })
const args = () => (sb.ops(RPC).find((o) => o[0] === 'args')?.[1] ?? null) as Record<string, any> | null
const rpcCount = () => sb.allOps(RPC).length
const sha = (salt: string, ip: string) => createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32)
const loneSurrogate = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s)
const withHeaders = (init: Record<string, string>) => vi.mocked(headers).mockResolvedValue(new Headers(init) as never)

beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    sb.on(RPC, { data: { ok: true, ref: 'LG-2611-ABCD' } })
    h.getAuthUser.mockReset()
    h.getAuthUser.mockResolvedValue({ id: 'user-1', email: 'a@example.test' })
    withHeaders({})
    process.env.SUPPORT_HASH_SALT = 'salt-1'
    vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => {
    for (const [k, v] of [['SUPPORT_HASH_SALT', ENV.salt], ['SUPABASE_SERVICE_ROLE_KEY', ENV.key]] as const) {
        if (v === undefined) delete process.env[k]; else process.env[k] = v
    }
})

describe('submitSupport (IT-SUP)', () => {
    it.each([null, undefined, 'text', 42])('IT-SUP-01 input %j -> invalid, no DB, no auth lookup', async (input) => {
        expect(await submitSupport(input as never)).toEqual({ ok: false, code: 'invalid' })
        expect(rpcCount()).toBe(0)
        expect(h.getAuthUser).not.toHaveBeenCalled()
    })

    it('IT-SUP-02 honeypot filled -> ok with a fake ref; no RPC, no auth lookup', async () => {
        const r = await submitSupport(valid({ website: 'http://spam.example' }) as never)
        expect(r).toMatchObject({ ok: true })
        expect((r as { ref: string }).ref).toMatch(/^LG-\d{4}-[A-HJKMNP-Z2-9]{4}$/)
        expect(rpcCount()).toBe(0)
        expect(h.getAuthUser).not.toHaveBeenCalled()
    })

    it.each([
        ['bad kind', { kind: 'nope' }, false],
        ['subject 2 chars', { subject: 'ab' }, false], ['subject 3 chars', { subject: 'abc' }, true],
        ['subject 2 chars + spaces', { subject: '  ab  ' }, false],
        ['body 9 chars', { body: 'x'.repeat(9) }, false], ['body 10 chars', { body: 'x'.repeat(10) }, true],
        ['Thai subject 3 chars', { subject: 'ปัญหา' }, true],
    ])('IT-SUP-03 %s', async (_n, o, ok) => {
        const r = await submitSupport(valid(o) as never)
        expect(r.ok).toBe(ok)
        if (!ok) expect(r).toEqual({ ok: false, code: 'invalid' })
    })

    it('IT-SUP-04 valid data but signed out -> login; invalid data + signed out -> invalid (order is locked)', async () => {
        h.getAuthUser.mockResolvedValue(null)
        expect(await submitSupport(valid() as never)).toEqual({ ok: false, code: 'login' })
        expect(await submitSupport(valid({ subject: '' }) as never)).toEqual({ ok: false, code: 'invalid' })
        expect(rpcCount()).toBe(0)
    })

    it('IT-SUP-05 subject / body are trimmed and cut at 120 / 4000 before sending', async () => {
        await submitSupport(valid({ subject: `  ${'s'.repeat(200)}  `, body: 'b'.repeat(5000) }) as never)
        expect(args()!.p_subject).toHaveLength(120)
        expect(args()!.p_body).toHaveLength(4000)
    })

    it.each([['en', 'en'], ['th', 'th'], ['fr', 'th'], ['EN', 'th'], [undefined, 'th']])('IT-SUP-06 locale %j -> %s', async (l, want) => {
        await submitSupport(valid({ locale: l }) as never)
        expect(args()!.p_locale).toBe(want)
        expect(args()!.p_context.locale).toBe(want)
    })

    it('IT-SUP-07 calls only the service RPC with the signed-in user and email', async () => {
        await submitSupport(valid() as never)
        expect(sb.client.rpc).toHaveBeenCalledTimes(1)
        expect(sb.client.rpc).toHaveBeenCalledWith('support_submit_svc', expect.any(Object))
        expect(sb.client.from).not.toHaveBeenCalled()
        expect(args()).toMatchObject({ p_user: 'user-1', p_kind: 'bug', p_email: 'a@example.test' })
        h.getAuthUser.mockResolvedValue({ id: 'user-2' })
        await submitSupport(valid() as never)
        expect(args()!.p_email).toBeNull()
    })

    describe('IT-SUP-08 ip hash', () => {
        it('uses the first x-forwarded-for entry, hashed with the salt (32 hex), never the raw IP', async () => {
            withHeaders({ 'x-forwarded-for': ' 1.2.3.4 , 5.6.7.8', 'x-real-ip': '9.9.9.9' })
            await submitSupport(valid() as never)
            expect(args()!.p_ip_hash).toBe(sha('salt-1', '1.2.3.4'))
            expect(args()!.p_ip_hash).toMatch(/^[0-9a-f]{32}$/)
            expect(JSON.stringify(args())).not.toMatch(/1\.2\.3\.4|5\.6\.7\.8|9\.9\.9\.9/)
        })
        it('falls back to x-real-ip; no header at all -> null', async () => {
            withHeaders({ 'x-real-ip': '9.9.9.9' })
            await submitSupport(valid() as never)
            expect(args()!.p_ip_hash).toBe(sha('salt-1', '9.9.9.9'))
            withHeaders({})
            await submitSupport(valid() as never)
            expect(args()!.p_ip_hash).toBeNull()
        })
        it('different salt -> different hash; no SUPPORT_HASH_SALT -> service key is the salt', async () => {
            withHeaders({ 'x-forwarded-for': '1.2.3.4' })
            await submitSupport(valid() as never); const a = args()!.p_ip_hash
            process.env.SUPPORT_HASH_SALT = 'salt-2'
            await submitSupport(valid() as never); expect(args()!.p_ip_hash).not.toBe(a)
            delete process.env.SUPPORT_HASH_SALT
            process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key'
            await submitSupport(valid() as never); expect(args()!.p_ip_hash).toBe(sha('svc-key', '1.2.3.4'))
        })
        // F-NEW-26: with neither env set the salt is '' and the hash is a plain sha256 of the IP, silently
        it.fails('with no salt and no service key the IP is not stored as an unsalted hash', async () => {
            delete process.env.SUPPORT_HASH_SALT; delete process.env.SUPABASE_SERVICE_ROLE_KEY
            withHeaders({ 'x-forwarded-for': '1.2.3.4' })
            await submitSupport(valid() as never)
            expect(args()!.p_ip_hash).toBeNull()
        })
    })

    describe('IT-SUP-09 technical context', () => {
        it('attach=false -> only request_id (uuid) and locale', async () => {
            withHeaders({ 'user-agent': 'UA/1' })
            await submitSupport(valid({ attach: false, context: { from: '/x', theme: 'dark' } }) as never)
            expect(Object.keys(args()!.p_context).sort()).toEqual(['locale', 'request_id'])
            expect(args()!.p_context.request_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        })
        it('attach=true -> whitelisted keys, truncated, bad theme dropped, unknown keys never sent', async () => {
            withHeaders({ 'user-agent': 'U'.repeat(400) })
            await submitSupport(valid({ attach: true, context: { from: 'f'.repeat(400), viewport: '1280x720', theme: 'dark', extra: 'x' } }) as never)
            const c = args()!.p_context
            expect(Object.keys(c).sort()).toEqual(['from', 'locale', 'request_id', 'theme', 'ua', 'viewport'])
            expect(c.from).toHaveLength(300); expect(c.ua).toHaveLength(300); expect(c.theme).toBe('dark')
            await submitSupport(valid({ attach: true, context: { theme: 'neon', viewport: 'v'.repeat(40) } }) as never)
            expect(args()!.p_context.theme).toBeUndefined()
            expect(args()!.p_context.viewport).toHaveLength(20)
        })
    })

    it('IT-SUP-10 RPC error -> generic error code, nothing leaked, logged', async () => {
        sb.reset(); sb.on(RPC, { error: { message: 'relation support_tickets secret detail', code: 'XX000' } })
        const r = await submitSupport(valid() as never)
        expect(r).toEqual({ ok: false, code: 'error' })
        expect(JSON.stringify(r)).not.toContain('secret')
        expect(console.error).toHaveBeenCalled()
    })

    it.each([
        [{ ok: true, ref: 'LG-2611-ZZZZ' }, { ok: true, ref: 'LG-2611-ZZZZ' }],
        [{ ok: false, code: 'rate_limited' }, { ok: false, code: 'rate_limited' }],
        [{ ok: false, code: 'login' }, { ok: false, code: 'login' }],
        [{ ok: false, code: 'invalid' }, { ok: false, code: 'invalid' }],
        [{ ok: false, code: 'weird' }, { ok: false, code: 'error' }],
        [{ ok: true }, { ok: false, code: 'error' }],
        [null, { ok: false, code: 'error' }],
    ])('IT-SUP-11 RPC data %j -> %j', async (data, want) => {
        sb.reset(); sb.on(RPC, { data })
        expect(await submitSupport(valid() as never)).toEqual(want)
    })

    it('IT-SUP-12 auth lookup / headers throwing never escapes', async () => {
        h.getAuthUser.mockRejectedValue(new Error('boom'))
        expect(await submitSupport(valid() as never)).toEqual({ ok: false, code: 'error' })
        h.getAuthUser.mockResolvedValue({ id: 'u' })
        vi.mocked(headers).mockRejectedValue(new Error('no request scope'))
        expect(await submitSupport(valid() as never)).toEqual({ ok: false, code: 'error' })
    })

    it.each([[123], [{ a: 1 }], [['x']]])('IT-SUP-13 subject %j (wrong type) -> invalid, no throw', async (subject) => {
        expect(await submitSupport(valid({ subject }) as never)).toEqual({ ok: false, code: 'invalid' })
    })

    describe('IT-SUP-14 cut() must not split an emoji (F-NEW-31)', () => {
        it.fails('subject cut at 120 leaves no lone surrogate', async () => {
            await submitSupport(valid({ subject: `${'a'.repeat(119)}😀tail` }) as never)
            expect(loneSurrogate(args()!.p_subject)).toBe(false)
        })
        it.fails('body cut at 4000 leaves no lone surrogate', async () => {
            await submitSupport(valid({ body: `${'b'.repeat(3999)}😀tail` }) as never)
            expect(loneSurrogate(args()!.p_body)).toBe(false)
        })
    })
})
