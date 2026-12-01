// apps/web/tests/db/rate-limit-triggers.db.test.ts   P0/P1
// public.trg_rate_limit() + the triggers bound to it.
// Behaviour is tested on a TEMP table (dropped with the transaction) so it does not depend on the shape of the real tables.
// Plain failing tests = unknown whether DB or test is wrong; if red, check, then log it (switch to it.fails).
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

const EXPECTED = [
    ['book_domain_requests', 'book_domain_requests_rl'],
    ['follows', 'follows_rl'],
    ['likes', 'likes_rl'],
    ['music_clips', 'clips_rl'],
    ['reports', 'reports_rl'],
    ['saves', 'saves_rl'],
] as const

describe.skipIf(!DB_URL)('DB trigger rate limit (DB-RL)', () => {
    const { q, as, inTx, mkUser } = useDb()

    type TriggerRow = { tbl: string; tgname: string; tgtype: number; enabled: string; args: string }

    const triggers = async () => ((await q(
        `select c.relname as tbl, t.tgname, t.tgtype::int as tgtype, t.tgenabled::text as enabled, encode(t.tgargs, 'hex') as args
       from pg_trigger t join pg_class c on c.oid = t.tgrelid
      where t.tgfoid = 'public.trg_rate_limit'::regproc and not t.tgisinternal`)).rows as unknown as TriggerRow[])
        .map((r) => ({ ...r, argv: Buffer.from(r.args, 'hex').toString('utf8').split('\0').slice(0, -1) }))

    /** temp table guarded by trg_rate_limit(key, 2 hits, 3600 s) */
    const guarded = async (name = 'qa_rl', key = 'qa_rl') => {
        await q(`create temp table ${name}(x int) on commit drop`)
        await q(`create trigger ${name}_t before insert on ${name} for each row execute function public.trg_rate_limit('${key}', '2', '3600')`)
        await q(`grant insert on ${name} to authenticated`)
    }
    const put = (t = 'qa_rl') => q(`insert into ${t} values (1)`)
    const claim = (uid: string) => q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })])
    const setRole = (uid: string, role: string) => q('update public.users set role = $2 where id = $1', [uid, role])

    describe('wiring', () => {
        it('DB-RL-01 the six expected tables are bound to trg_rate_limit', async () => {
            const got = (await triggers()).map((t) => `${t.tbl}.${t.tgname}`)
            expect(got).toEqual(expect.arrayContaining(EXPECTED.map(([a, b]) => `${a}.${b}`)))
        })
        it('DB-RL-02 every bound trigger is enabled, BEFORE INSERT, FOR EACH ROW', async () => {
            for (const t of await triggers()) {
                expect(t.enabled, t.tgname).not.toBe('D')
                expect(t.tgtype & 7, t.tgname).toBe(7) // 1 row | 2 before | 4 insert
            }
        })
        it('DB-RL-03 every trigger passes (key, positive integer, positive integer)', async () => {
            for (const t of await triggers()) {
                expect(t.argv, t.tgname).toHaveLength(3)
                expect(t.argv[0], t.tgname).not.toBe('')
                expect(t.argv[1], t.tgname).toMatch(/^[1-9]\d*$/)
                expect(t.argv[2], t.tgname).toMatch(/^[1-9]\d*$/)
            }
        })
        // _rl_over (20261113000005) deletes EVERY rate_limits row older than 2 hours, whatever its key.
        it('DB-RL-04 no trigger window is longer than the 2 h cleanup in _rl_over (else the counter is wiped early)', async () => {
            const tooLong = (await triggers()).filter((t) => Number(t.argv[2]) > 7200).map((t) => `${t.tgname}: ${t.argv[2]}s`)
            expect(tooLong).toEqual([])
        })
        it('DB-RL-05 anon / authenticated cannot call check_rate_limit directly (could burn another user\'s quota)', async () => {
            const r = (await q(`select r as role, has_function_privilege(r, 'public.check_rate_limit(text,integer,integer)', 'execute') as can
                                  from unnest(array['anon','authenticated']) r`)).rows
            expect(r.filter((x) => x.can).map((x) => x.role)).toEqual([])
        })
    })

    describe('behaviour (temp table, max 2)', () => {
        it('DB-RL-06 a normal user gets 2 inserts, the 3rd raises rate_limited (P0001)', () => inTx(async () => {
            await guarded(); const u = await mkUser('rl')
            let ok = 0
            await expect(as(u, async () => { await put(); ok++; await put(); ok++; await put() }))
                .rejects.toMatchObject({ code: 'P0001', message: 'rate_limited' })
            expect(ok).toBe(2)
        }))
        it.each(['admin', 'moderator'])('DB-RL-07 %s is not limited', (role) => inTx(async () => {
            await guarded(); const u = await mkUser('rl'); await setRole(u, role)
            await as(u, async () => { for (let i = 0; i < 5; i++) await put() })
        }))
        it('DB-RL-08 no auth.uid() (service / SQL jobs) is not limited', () => inTx(async () => {
            await guarded()
            for (let i = 0; i < 5; i++) await put()
            expect((await q('select count(*)::int as n from qa_rl')).rows[0].n).toBe(5)
        }))
        it('DB-RL-09 quota is per user', () => inTx(async () => {
            await guarded(); const [a, b] = [await mkUser('rla'), await mkUser('rlb')]
            await as(a, async () => { await put(); await put(); await claim(b); await put(); await put() })
        }))
        it('DB-RL-10 quota is per trigger key', () => inTx(async () => {
            await guarded('qa_rl', 'qa_one'); await guarded('qa_rl2', 'qa_two'); const u = await mkUser('rl')
            await as(u, async () => { await put(); await put(); await put('qa_rl2'); await put('qa_rl2') })
        }))
    })
})
