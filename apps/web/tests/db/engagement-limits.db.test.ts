// apps/web/tests/db/engagement-limits.db.test.ts   P1
// Gaps left by engagement.db.test.ts (DB-ENG-05 = like/min, DB-ENG-09 = follow/min are NOT repeated here).
// likes / saves / follows are limited TWICE: _rl_over inside the RPC and the *_rl trigger on insert. 15-17 prove they agree.
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

type Kind = 'like' | 'save' | 'follow'
const RPC: Record<Kind, string> = { like: 'set_article_like', save: 'set_article_save', follow: 'set_follow' }
const LIMIT: Record<Kind, { min: number; hour: number }> = {
    like: { min: 30, hour: 300 }, save: { min: 30, hour: 300 }, follow: { min: 10, hour: 60 },
}
const LIMITED = { ok: false, code: 'rate_limited' }
const KINDS: Kind[] = ['like', 'save', 'follow']

describe.skipIf(!DB_URL)('DB engagement limits (DB-ENG-15+)', () => {
    const { q, as, inTx, mkUser, mkArticle } = useDb()

    const call = async (k: Kind, target: string, on: boolean) =>
        (await q(`select public.${RPC[k]}($1::uuid, $2::boolean) as r`, [target, on])).rows[0].r
    const setup = async (k: Kind) => {
        const [owner, actor] = [await mkUser('eo'), await mkUser('ea')]
        return { owner, actor, target: k === 'follow' ? owner : await mkArticle(owner) }
    }
    const seed = (k: Kind, uid: string, hits: number, minutesAgo = 0) => q(
        `insert into public.rate_limits(key, window_start, hits)
         values ($1, date_trunc('minute', now() - make_interval(mins => $3)), $2)`, [`${k}:${uid}`, hits, minutesAgo])
    const rows = async (k: Kind, actor: string) => {
        const col = k === 'follow' ? 'follower_id' : 'user_id'
        return (await q(`select count(*)::int as n from public.${k}s where ${col} = $1`, [actor])).rows[0].n as number
    }

    it.each([['DB-ENG-15', 'like'], ['DB-ENG-16', 'save'], ['DB-ENG-17', 'follow']] as const)(
        '%s %s: the full per-minute quota works through the RPC + trigger, then returns rate_limited (never throws)',
        (_id, k) => inTx(async () => {
            const { actor, target } = await setup(k)
            await as(actor, async () => {
                for (let i = 0; i < LIMIT[k].min; i++) {
                    expect(await call(k, target, i % 2 === 0), `call ${i + 1}`).toMatchObject({ ok: true })
                }
                expect(await call(k, target, true)).toEqual(LIMITED)
            })
        }))

    it.each(KINDS)('DB-ENG-18 %s: hourly cap, last allowed call passes', (k) => inTx(async () => {
        const { actor, target } = await setup(k)
        await seed(k, actor, LIMIT[k].hour - 1, 10)
        await as(actor, async () => { expect(await call(k, target, true)).toMatchObject({ ok: true }) })
    }))
    it.each(KINDS)('DB-ENG-19 %s: hourly cap exceeded -> rate_limited even in a fresh minute', (k) => inTx(async () => {
        const { actor, target } = await setup(k)
        await seed(k, actor, LIMIT[k].hour, 10)
        await as(actor, async () => { expect(await call(k, target, true)).toEqual(LIMITED) })
    }))
    it.each(KINDS)('DB-ENG-20 %s: hits older than 1 hour do not count', (k) => inTx(async () => {
        const { actor, target } = await setup(k)
        await seed(k, actor, LIMIT[k].hour, 61)
        await as(actor, async () => { expect(await call(k, target, true)).toMatchObject({ ok: true }) })
    }))
    it.each(KINDS)('DB-ENG-21 %s: a limited "turn off" leaves the existing row untouched', (k) => inTx(async () => {
        const { actor, target } = await setup(k)
        const cols = k === 'follow' ? 'follower_id, following_id' : 'user_id, article_id'
        await q(`insert into public.${k}s(${cols}) values ($1, $2)`, [actor, target])
        await seed(k, actor, LIMIT[k].min)
        await as(actor, async () => { expect(await call(k, target, false)).toEqual(LIMITED) })
        expect(await rows(k, actor)).toBe(1)
    }))
    it.each(KINDS)('DB-ENG-22 %s: a limited "turn on" creates no row', (k) => inTx(async () => {
        const { actor, target } = await setup(k)
        await seed(k, actor, LIMIT[k].min)
        await as(actor, async () => { expect(await call(k, target, true)).toEqual(LIMITED) })
        expect(await rows(k, actor)).toBe(0)
    }))
    it('DB-ENG-23 not_found calls still consume quota (counted before any table is touched)', () => inTx(async () => {
        const { actor, target } = await setup('like')
        await seed('like', actor, LIMIT.like.min - 1)
        await as(actor, async () => {
            expect(await call('like', '00000000-0000-4000-8000-000000000000', true)).toEqual({ ok: false, code: 'not_found' })
            expect(await call('like', target, true)).toEqual(LIMITED)
        })
    }))
    it('DB-ENG-24 an exhausted like quota does not block save', () => inTx(async () => {
        const { actor, target } = await setup('like')
        await seed('like', actor, LIMIT.like.min)
        await as(actor, async () => { expect(await call('save', target, true)).toMatchObject({ ok: true }) })
    }))
    it('DB-ENG-25 one user\'s exhausted quota does not block another user', () => inTx(async () => {
        const { actor, target } = await setup('like')
        const other = await mkUser('ex')
        await seed('like', actor, LIMIT.like.min)
        await as(other, async () => { expect(await call('like', target, true)).toMatchObject({ ok: true }) })
    }))
    // Current behaviour (F-NEW-44): the triggers and submit_music_suggestion exempt staff, these RPCs do not.
    it('DB-ENG-26 characterization: admin is still limited by the engagement RPCs', () => inTx(async () => {
        const { actor, target } = await setup('like')
        await q(`update public.users set role = 'admin' where id = $1`, [actor])
        await seed('like', actor, LIMIT.like.min)
        await as(actor, async () => { expect(await call('like', target, true)).toEqual(LIMITED) })
    }))
})
