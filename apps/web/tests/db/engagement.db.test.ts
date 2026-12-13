// apps/web/tests/db/engagement.db.test.ts   P1
// 20261113000004_engagement.sql: set_article_like / set_article_save / set_follow + rate limit + counters.
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb, newClient, code } from './_helpers'

describe.skipIf(!DB_URL)('DB engagement RPC (DB-ENG)', () => {
    const d = useDb()
    const { q, as, inTx, mkUser, mkArticle } = d

    const like = async (uid: string, art: string, on: boolean) =>
        (await as(uid, () => q('select public.set_article_like($1::uuid, $2::boolean) as r', [art, on]))).rows[0].r
    const save = async (uid: string, art: string, on: boolean) =>
        (await as(uid, () => q('select public.set_article_save($1::uuid, $2::boolean) as r', [art, on]))).rows[0].r
    const follow = async (uid: string, target: string, on: boolean) =>
        (await as(uid, () => q('select public.set_follow($1::uuid, $2::boolean) as r', [target, on]))).rows[0].r
    const counter = async (sql: string, p: unknown[]) => (await q(sql, p)).rows[0].n as number

    describe('like / save', () => {
        it('DB-ENG-01 like is idempotent (desired state, not toggle) and unlike returns to 0', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]; const art = await mkArticle(a)
            // each call is wrapped in a savepoint by as(), so persist between calls by running them in one callback
            await as(b, async () => {
                const one = (await q('select public.set_article_like($1::uuid, true) as r', [art])).rows[0].r
                const two = (await q('select public.set_article_like($1::uuid, true) as r', [art])).rows[0].r
                expect(one).toEqual({ ok: true, on: true, count: 1 })
                expect(two).toEqual({ ok: true, on: true, count: 1 })
                expect(await counter('select count(*)::int as n from public.likes where article_id = $1', [art])).toBe(1)
                expect((await q('select public.set_article_like($1::uuid, false) as r', [art])).rows[0].r).toEqual({ ok: true, on: false, count: 0 })
                expect(await counter('select like_count as n from public.articles where id = $1', [art])).toBe(0)
            })
        }))
        it('DB-ENG-02 save behaves the same and keeps save_count equal to the real rows', () => inTx(async () => {
            const [a, b, c] = [await mkUser('a'), await mkUser('b'), await mkUser('c')]; const art = await mkArticle(a)
            await q('insert into public.saves(user_id, article_id) values ($1, $2)', [c, art])   // a row the counter has not seen
            await as(b, async () => {
                expect((await q('select public.set_article_save($1::uuid, true) as r', [art])).rows[0].r).toEqual({ ok: true, on: true, count: 2 })
            })
        }))
        it.each([
            ['draft', { status: 'draft' }], ['deleted', { deleted: true }], ['followers-only', { visibility: 'followers' }],
        ])('DB-ENG-03 %s article cannot be liked/saved (not_found)', async (_n, o) => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]; const art = await mkArticle(a, o)
            expect(await like(b, art, true)).toEqual({ ok: false, code: 'not_found' })
            expect(await save(b, art, true)).toEqual({ ok: false, code: 'not_found' })
        }))
        it('DB-ENG-04 unknown article id -> not_found', () => inTx(async () => {
            const b = await mkUser('b')
            expect(await like(b, '00000000-0000-4000-8000-000000000000', true)).toEqual({ ok: false, code: 'not_found' })
        }))
        it('DB-ENG-05 like rate limit: 30/min allowed, 31st -> rate_limited', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]; const art = await mkArticle(a)
            await q(`insert into public.rate_limits(key, window_start, hits) values ('like:' || $1::text, date_trunc('minute', now()), 29)`, [b])
            await as(b, async () => {
                expect((await q('select public.set_article_like($1::uuid, true) as r', [art])).rows[0].r.ok).toBe(true)
                expect((await q('select public.set_article_like($1::uuid, true) as r', [art])).rows[0].r).toEqual({ ok: false, code: 'rate_limited' })
            })
        }))
        // DB-ENG-06 (F-B4-10, fixed in 20261212000017): a user can always remove their own like/save; adding still needs a public article
        for (const [kind, table, fn] of [['like', 'likes', 'set_article_like'], ['save', 'saves', 'set_article_save']] as const) {
            it.each([['made private', `visibility = 'followers'`], ['deleted', 'deleted_at = now()']])(
                `DB-ENG-06 ${kind}: removing it still works after the article is %s, but adding a new one is refused`, (_n, change) => inTx(async () => {
                    const [a, b] = [await mkUser('a'), await mkUser('b')]; const art = await mkArticle(a)
                    await q(`insert into public.${table}(user_id, article_id) values ($1, $2)`, [b, art])
                    await q(`update public.articles set ${change} where id = $1`, [art])
                    await as(b, async () => {
                        expect((await q(`select public.${fn}($1::uuid, true) as r`, [art])).rows[0].r).toEqual({ ok: false, code: 'not_found' })
                        expect((await q(`select public.${fn}($1::uuid, false) as r`, [art])).rows[0].r).toEqual({ ok: true, on: false, count: 0 })
                        expect(await counter(`select count(*)::int as n from public.${table} where user_id = $1 and article_id = $2`, [b, art])).toBe(0)
                    })
                }))
        }
    })

    describe('follow', () => {
        it('DB-ENG-07 follow updates both counters, is idempotent, unfollow reverts', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await as(a, async () => {
                const f1 = (await q('select public.set_follow($1::uuid, true) as r', [b])).rows[0].r
                const f2 = (await q('select public.set_follow($1::uuid, true) as r', [b])).rows[0].r
                expect(f1).toEqual({ ok: true, on: true, count: 1 })
                expect(f2).toEqual(f1)
                expect(await counter('select following_count as n from public.users where id = $1', [a])).toBe(1)
                expect(await counter('select follower_count as n from public.users where id = $1', [b])).toBe(1)
                expect((await q('select public.set_follow($1::uuid, false) as r', [b])).rows[0].r).toEqual({ ok: true, on: false, count: 0 })
                expect(await counter('select following_count as n from public.users where id = $1', [a])).toBe(0)
            })
        }))
        it('DB-ENG-08 cannot follow yourself (self) or a deleted / unknown user (not_found)', () => inTx(async () => {
            const [a, gone] = [await mkUser('a'), await mkUser('g')]
            await q('update public.users set deleted_at = now() where id = $1', [gone])
            expect(await follow(a, a, true)).toEqual({ ok: false, code: 'self' })
            expect(await follow(a, gone, true)).toEqual({ ok: false, code: 'not_found' })
            expect(await follow(a, '00000000-0000-4000-8000-000000000000', true)).toEqual({ ok: false, code: 'not_found' })
        }))
        it('DB-ENG-09 follow rate limit is 10/min (matches sec_p1 comment): 10th ok, 11th rate_limited', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await q(`insert into public.rate_limits(key, window_start, hits) values ('follow:' || $1::text, date_trunc('minute', now()), 9)`, [a])
            await as(a, async () => {
                expect((await q('select public.set_follow($1::uuid, true) as r', [b])).rows[0].r.ok).toBe(true)
                expect((await q('select public.set_follow($1::uuid, true) as r', [b])).rows[0].r).toEqual({ ok: false, code: 'rate_limited' })
            })
        }))
    })

    describe('direct table writes are still open (revoke is commented out in the migration)', () => {
        it('DB-ENG-10 a stranger cannot insert a like on someone else\'s DRAFT through PostgREST (plan 15 #7)', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]; const draft = await mkArticle(a, { status: 'draft' })
            await expect(as(b, () => q('insert into public.likes(user_id, article_id) values ($1, $2)', [b, draft]))).rejects.toBeTruthy()
        }))
        it('DB-ENG-11 if direct like inserts are allowed, like_count still equals the real rows (else: client can drift the counter)', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]; const art = await mkArticle(a)
            const n = await as(b, async () => {
                await q('insert into public.likes(user_id, article_id) values ($1, $2)', [b, art])
                return (await q('select like_count from public.articles where id = $1', [art])).rows[0].like_count as number
            }).catch((e) => { if (code(e) === '42501') return 1; throw e })   // denied = direct writes closed = nothing to drift
            expect(n).toBe(1)
        }))
        it('DB-ENG-12 self-follow is rejected at the table level (plan 15 #4; red = missing CHECK follower_id <> following_id)', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(q('insert into public.follows(follower_id, following_id) values ($1, $1)', [a])).rejects.toBeTruthy()
        }))
    })

    describe('concurrency (commits real rows, cleans up in finally; relies on auth.users ON DELETE CASCADE)', () => {
        // Two users like the same article at the same time. Each recomputes count(*) without seeing the other's uncommitted row,
        // then the second `update ... where like_count is distinct from <its count>` is a no-op -> 2 likes, like_count = 1.
        type Race = { real: number; stored: number }
        let race: Promise<Race> | null = null
        async function runRace(): Promise<Race> {
            const [c1, c2] = [await newClient(), await newClient()]
            const ids: string[] = []
            let art = ''
            try {
                const [a, u1, u2] = [await mkUser('ca'), await mkUser('cb'), await mkUser('cc')]
                ids.push(a, u1, u2); art = await mkArticle(a)
                const begin = async (c: typeof c1, uid: string) => {
                    await c.query('begin'); await c.query('set local role authenticated')
                    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })])
                }
                await begin(c1, u1); await c1.query('select public.set_article_like($1::uuid, true)', [art])
                await begin(c2, u2)
                const second = c2.query('select public.set_article_like($1::uuid, true)', [art])   // blocks on c1's row lock
                await new Promise((r) => setTimeout(r, 500))
                await c1.query('commit'); await second; await c2.query('commit')
                const r = (await q('select (select count(*)::int from public.likes where article_id = $1) as real, like_count as stored from public.articles where id = $1', [art])).rows[0]
                return { real: r.real, stored: r.stored }
            } finally {
                for (const c of [c1, c2]) { await c.query('rollback').catch(() => { }); await c.end() }
                if (art) await q('delete from public.likes where article_id = $1', [art]).catch(() => { })
                if (ids.length) {
                    await q(`delete from public.rate_limits where key like any (select 'like:' || x from unnest($1::text[]) x)`, [ids]).catch(() => { })
                    await q('delete from public.articles where author_id = any($1::uuid[])', [ids]).catch(() => { })
                    await q('delete from auth.users where id = any($1::uuid[])', [ids]).catch(() => { })
                }
            }
        }
        it('DB-ENG-13 harness sanity: both concurrent likes were stored', async () => {
            race ??= runRace()
            expect((await race).real).toBe(2)
        }, 20_000)
        // F-B4-09: lost update on the denormalised counter (self-heals on the next like/unlike)
        it('DB-ENG-14 like_count equals the number of like rows after two concurrent likes', async () => {
            race ??= runRace()
            const r = await race
            expect(r.stored).toBe(r.real)
        }, 20_000)
    })
})