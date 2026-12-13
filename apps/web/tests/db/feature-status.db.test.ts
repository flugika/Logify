// Place at apps/web/tests/db/feature-status.db.test.ts   (NOT RUN YET - written from 20261202000000_feature_status.sql)
// Run: pnpm test:db   (or SUPABASE_DB_URL=... pnpm vitest run --project db tests/db/feature-status.db.test.ts)
// Every test runs in a transaction that is rolled back. If a test is red, read the message first:
// it may be a later migration that legitimately changed behaviour (then update the test), or a real gap (log it in docs/test-findings.md).
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb, fnPrivs } from './_helpers'
import { makeAct } from './_act'

const PAST = () => new Date(Date.now() - 3600e3).toISOString()
const FUTURE = () => new Date(Date.now() + 3600e3).toISOString()

describe.skipIf(!DB_URL)('DB feature status (DB-FS)', () => {
    const d = useDb()
    const { q, inTx, as, attempt, mkUser, setRole, mkArticle, grantPlus } = d
    const act = makeAct(q)

    const setStatus = (key: string, status: 'live' | 'coming_soon' | 'off', until: string | null = null, reason: string | null = null) =>
        q(`insert into public.feature_status(feature_key, status, reason, until) values ($1, $2, $3, $4)
           on conflict (feature_key) do update set status = excluded.status, reason = excluded.reason, until = excluded.until`,
            [key, status, reason, until])
    const state = async (key: string | null) => (await q('select public.feature_state($1) as s', [key])).rows[0].s as string
    const rowOf = async (key: string) => (await q('select * from public.feature_status where feature_key = $1', [key])).rows[0]

    describe('privileges', () => {
        it('DB-FS-01 clients have no direct privilege on feature_status; service_role has', async () => {
            for (const role of ['anon', 'authenticated'])
                for (const p of ['select', 'insert', 'update', 'delete', 'truncate'])
                    expect((await q(`select has_table_privilege($1, 'public.feature_status', $2) as ok`, [role, p])).rows[0].ok, `${role} ${p}`).toBe(false)
            expect((await q(`select has_table_privilege('service_role', 'public.feature_status', 'select') as ok`)).rows[0].ok).toBe(true)
        })
        it('DB-FS-02 function ACLs: readers for everyone, admin RPCs for signed-in only, guard trigger for nobody', async () => {
            for (const n of ['feature_state', 'feature_status_public'])
                for (const f of await fnPrivs(d.client, n)) expect([f.anon, f.auth], f.sig).toEqual([true, true])
            for (const n of ['admin_feature_status_list', 'admin_set_feature_status'])
                for (const f of await fnPrivs(d.client, n)) expect([f.anon, f.auth], f.sig).toEqual([false, true])
            for (const f of await fnPrivs(d.client, 'trg_feature_guard')) expect([f.anon, f.auth], f.sig).toEqual([false, false])
        })
    })

    describe('feature_state / feature_status_public', () => {
        it('DB-FS-03 unknown key and null key are live; off / coming_soon are reported; an expired "off" is live again', () => inTx(async () => {
            expect(await state('dbt.unknown_key')).toBe('live')
            expect(await state(null)).toBe('live')
            await setStatus('dbt.k_off', 'off')
            await setStatus('dbt.k_soon', 'coming_soon')
            await setStatus('dbt.k_off_future', 'off', FUTURE())
            await setStatus('dbt.k_off_past', 'off', PAST())
            await setStatus('dbt.k_soon_past', 'coming_soon', PAST())   // "until" only expires "off"
            expect(await state('dbt.k_off')).toBe('off')
            expect(await state('dbt.k_soon')).toBe('coming_soon')
            expect(await state('dbt.k_off_future')).toBe('off')
            expect(await state('dbt.k_off_past')).toBe('live')
            expect(await state('dbt.k_soon_past')).toBe('coming_soon')
        }))
        it('DB-FS-04 anon map lists only non-live keys and never exposes the reason', () => inTx(async () => {
            await setStatus('dbt.k_soon', 'coming_soon', null, 'dbt-secret-reason')
            await setStatus('dbt.k_live', 'live')
            await setStatus('dbt.k_off_past', 'off', PAST())
            const m = (await as(null, () => q('select public.feature_status_public() as m'))).rows[0].m as Record<string, string>
            expect(m['dbt.k_soon']).toBe('coming_soon')
            expect(m).not.toHaveProperty('dbt.k_live')
            expect(m).not.toHaveProperty('dbt.k_off_past')
            expect(JSON.stringify(m)).not.toContain('dbt-secret-reason')
        }))
        it('DB-FS-05 feature_state fails open (live) when the table cannot be read', () => inTx(async () => {
            await setStatus('dbt.k_off', 'off')
            await q('alter table public.feature_status rename to feature_status_dbt')
            expect(await state('dbt.k_off')).toBe('live')
        }))
    })

    describe('admin RPC', () => {
        it('DB-FS-06 anon / user / moderator are refused (42501) and nothing is written', () => inTx(async () => {
            const [u, mod] = [await mkUser('u'), await mkUser('m')]
            await setRole(mod, 'moderator')
            for (const who of [null, u, mod]) {
                await expect(as(who, () => q(`select public.admin_set_feature_status('dbt.k_x', 'off')`))).rejects.toMatchObject({ code: '42501' })
                await expect(as(who, () => q('select public.admin_feature_status_list()'))).rejects.toMatchObject({ code: '42501' })
            }
            expect(await rowOf('dbt.k_x')).toBeUndefined()
        }))
        it('DB-FS-07 admin: set / overwrite / delete, reason trimmed + cut at 200, until kept only for "off", every change logged', () => inTx(async () => {
            const adm = await mkUser('a'); await setRole(adm, 'admin')
            const long = '  ' + 'x'.repeat(300) + '  '
            await act(adm, () => q(`select public.admin_set_feature_status($1, 'off', $2, $3)`, ['dbt.k_a', long, FUTURE()]))
            let r = await rowOf('dbt.k_a')
            expect([r.status, r.reason.length, r.until !== null, r.updated_by]).toEqual(['off', 200, true, adm])
            await act(adm, () => q(`select public.admin_set_feature_status($1, 'coming_soon', 'soon', $2)`, ['dbt.k_a', FUTURE()]))
            r = await rowOf('dbt.k_a')
            expect([r.status, r.until]).toEqual(['coming_soon', null])
            const list = (await act(adm, () => q('select public.admin_feature_status_list() as l'))).rows[0].l as Array<Record<string, unknown>>
            expect(list.find((x) => x.key === 'dbt.k_a')).toMatchObject({ status: 'coming_soon', reason: 'soon' })
            await act(adm, () => q(`select public.admin_set_feature_status($1, 'live')`, ['dbt.k_a']))
            expect(await rowOf('dbt.k_a')).toBeUndefined()
            const n = (await q(`select count(*)::int as n from public.moderation_log where action = 'feature_status' and actor_id = $1`, [adm])).rows[0].n
            expect(n).toBe(3)
        }))
        it('DB-FS-08 admin: malformed key / unknown status are rejected', () => inTx(async () => {
            const adm = await mkUser('a'); await setRole(adm, 'admin')
            await expect(attempt(() => act(adm, () => q(`select public.admin_set_feature_status('Bad Key', 'off')`)))).rejects.toThrow(/bad_key/)
            await expect(attempt(() => act(adm, () => q(`select public.admin_set_feature_status('dbt.k_a', 'paused')`)))).rejects.toThrow(/bad_status/)
        }))
    })

    describe('guards (triggers on the table, so they also cover direct writes)', () => {
        it('DB-FS-09 engage.like off: a normal user cannot like, can still un-like, admin is exempt, live again = works', () => inTx(async () => {
            const [author, u, adm] = [await mkUser('a'), await mkUser('u'), await mkUser('adm')]
            await setRole(adm, 'admin')
            const art = await mkArticle(author)
            const call = (who: string, on: boolean) => act(who, () => q('select public.set_article_like($1, $2) as r', [art, on]))
            expect((await call(u, true)).rows[0].r.ok).toBe(true)
            await setStatus('engage.like', 'off')
            // BEFORE INSERT fires before "on conflict do nothing", so even a repeated like is refused
            await expect(attempt(() => call(u, true))).rejects.toThrow(/feature_disabled:engage\.like/)
            expect((await call(u, false)).rows[0].r.ok).toBe(true)          // un-like is not guarded
            await expect(attempt(() => call(u, true))).rejects.toThrow(/feature_disabled:engage\.like/)
            expect((await call(adm, true)).rows[0].r.ok).toBe(true)
            await setStatus('engage.like', 'live')
            expect((await call(u, true)).rows[0].r.ok).toBe(true)
        }))
        it('DB-FS-10 article.write off: insert and content edit are refused; "until" in the past lifts it', () => inTx(async () => {
            const a = await mkUser('a')
            const art = await mkArticle(a, { status: 'draft' })
            await setStatus('article.write', 'off')
            await expect(as(a, () => q(`insert into public.articles(author_id, slug, title) values ($1, 'dbt-fs-w1', 't')`, [a]))).rejects.toThrow(/feature_disabled:article\.write/)
            await expect(as(a, () => q(`update public.articles set content = '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb where id = $1`, [art])))
                .rejects.toThrow(/feature_disabled:article\.write/)
            await setStatus('article.write', 'off', PAST())
            expect((await as(a, () => q(`update public.articles set content = '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb where id = $1`, [art]))).rowCount).toBe(1)
        }))
        it('DB-FS-11 article.publish off: draft -> published is refused, editing the draft is not', () => inTx(async () => {
            const a = await mkUser('a')
            const art = await mkArticle(a, { status: 'draft' })
            await setStatus('article.publish', 'coming_soon')
            await expect(as(a, () => q(`update public.articles set status = 'published', ownership_confirmed_at = now() where id = $1`, [art])))
                .rejects.toThrow(/feature_disabled:article\.publish/)
            expect((await as(a, () => q(`update public.articles set title = 'still editable' where id = $1`, [art]))).rowCount).toBe(1)
        }))
        it('DB-FS-12 auth.signup off / coming_soon blocks new accounts; expired or live lets them in', () => inTx(async () => {
            await setStatus('auth.signup', 'off')
            await expect(attempt(() => mkUser('s'))).rejects.toThrow(/feature_disabled:auth\.signup/)
            await setStatus('auth.signup', 'coming_soon')
            await expect(attempt(() => mkUser('s'))).rejects.toThrow(/feature_disabled:auth\.signup/)
            await setStatus('auth.signup', 'off', PAST())
            await expect(mkUser('s')).resolves.toBeTruthy()
            await setStatus('auth.signup', 'live')
            await expect(mkUser('s')).resolves.toBeTruthy()
        }))
    })

    describe('entitlements', () => {
        it('DB-FS-13 a Plus feature that is not live gives no access even to a paying user', async (ctx) => {
            await inTx(async () => {
                const { rows } = await q(
                    `select f.key from public.features f
                       join public.plan_features pf on pf.feature_id = f.id
                       join public.plans p on p.id = pf.plan_id and p.key = 'creator_plus'
                      where pf.enabled and f.is_active and public.feature_state(f.key) = 'live' limit 1`)
                if (!rows.length) return ctx.skip()
                const key = rows[0].key as string
                const u = await mkUser('p'); await grantPlus(u)
                const has = () => as(u, async () => (await q('select public.has_feature($1) as ok', [key])).rows[0].ok as boolean)
                expect(await has(), 'precondition: Plus user has the feature').toBe(true)
                await setStatus(key, 'coming_soon')
                expect(await has()).toBe(false)
                await setStatus(key, 'live')
                expect(await has()).toBe(true)
            })
        })
        it('DB-FS-14 can_add never says yes to a negative used-count and agrees with feature_limit (free and Plus user)', () => inTx(async () => {
            const keys = ['collection.max_count', 'workspace.max_count']
            for (const k of keys) await setStatus(k, 'live')   // seeded as coming_soon, which forces every limit to 0
            const free = await mkUser('f')
            const plus = await mkUser('p'); await grantPlus(plus)
            for (const who of [free, plus]) for (const k of keys) {
                const lim = (await as(who, () => q('select public.feature_limit($1) as l', [k]))).rows[0].l as number
                const can = async (n: number) => (await as(who, () => q('select public.can_add($1, $2) as ok', [k, n]))).rows[0].ok as boolean
                expect(await can(-1), `${k} used=-1 limit=${lim}`).toBe(lim === -1)
                expect(await can(0), `${k} used=0 limit=${lim}`).toBe(lim !== 0)
                if (lim > 0) {
                    expect(await can(lim - 1), `${k} used=limit-1`).toBe(true)
                    expect(await can(lim), `${k} used=limit`).toBe(false)
                }
            }
        }))
    })
})