// apps/web/tests/db/billing-gaps.db.test.ts   P0/P1
// Cases NOT covered by billing.db.test.ts (DB-BILL-01..24). Same rules: it.fails = DB differs from the rule in the title.
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb, newClient } from './_helpers'

const DAY = 864e5
const iso = (ms: number) => new Date(ms).toISOString()

describe.skipIf(!DB_URL)('DB billing gaps (DB-BILL-25+)', () => {
    const d = useDb()
    const { q, inTx, mkUser, attempt } = d
    const run = (fn: () => Promise<void>) => (ctx: { skip: () => void }) => inTx(async () => {
        if (!(await d.planId('creator_plus'))) ctx.skip()
        await fn()
    })

    const UPSERT = `select public.billing_upsert_subscription($1::uuid, 'stripe', $2, 'creator_plus', $3, now(), $4::timestamptz, $5::timestamptz, false) as id`
    const up = (u: string, ref: string, status = 'active') => q(UPSERT, [u, ref, status, iso(Date.now() - DAY), iso(Date.now() + 30 * DAY)])
    const GRANT = `select public.billing_grant_period($1::uuid, 'creator_plus', $2, $3::int, 9900, 'thb') as r`
    const grant = async (u: string, ref: string, months = 1) => (await q(GRANT, [u, ref, months])).rows[0].r
    const revoke = async (ref: string) => (await q('select public.billing_revoke_period($1) as r', [ref])).rows[0].r
    const planOf = async (u: string) => (await q('select public._plan_of($1::uuid) as p', [u])).rows[0].p as number
    const row = async (ref: string) => (await q('select user_id, status from public.subscriptions where provider_subscription_id = $1', [ref])).rows[0]
    const pp = async (u: string, cond: string) =>
        (await q(`select (${cond}) as ok from public.subscriptions where user_id = $1 and provider = 'stripe_promptpay'`, [u])).rows[0]?.ok as boolean | undefined

    describe('card ref ownership', () => {
        // F-NEW-54: ON CONFLICT never compares user_id. B's own row is cancelled first, then A's row is updated.
        it.fails('DB-BILL-25 a subscription ref owned by user A cannot be applied to user B, and B keeps their own', run(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await up(a, 'sub_a'); await up(b, 'sub_b')
            await attempt(() => up(b, 'sub_a')).catch(() => { })
            expect(await row('sub_b')).toEqual({ user_id: b, status: 'active' })
        }))
    })

    describe('PromptPay next to another subscription row', () => {
        it('DB-BILL-26 card past_due still inside grace -> payment is unapplied (user still has Plus)', run(async () => {
            const u = await mkUser('a'); await up(u, 'sub_1', 'past_due')
            expect(await grant(u, 'cs_1')).toEqual({ unapplied: true })
        }))
        // F-NEW-53: grant_period looks at status only, the resolver also looks at dates -> user pays and stays on Free
        it.fails('DB-BILL-27 card past_due with grace over -> the PromptPay payment gives Plus', run(async () => {
            const u = await mkUser('a'); await up(u, 'sub_1', 'past_due')
            await q(`update public.subscriptions set grace_until = now() - interval '1 minute' where user_id = $1`, [u])
            expect(await planOf(u)).toBe(await d.planId('free'))
            await grant(u, 'cs_1')
            expect(await planOf(u)).toBe(await d.planId('creator_plus'))
        }))
        it.fails('DB-BILL-28 card row still "active" but its period ended -> the PromptPay payment gives Plus', run(async () => {
            const u = await mkUser('a'); await up(u, 'sub_1')
            await q(`update public.subscriptions set current_period_start = now() - interval '3 days', current_period_end = now() - interval '1 day' where user_id = $1`, [u])
            expect(await planOf(u)).toBe(await d.planId('free'))
            await grant(u, 'cs_1')
            expect(await planOf(u)).toBe(await d.planId('creator_plus'))
        }))
        it('DB-BILL-29 PromptPay row still "active" but ended -> new payment starts from now', run(async () => {
            const u = await mkUser('a'); await grant(u, 'cs_1')
            await q(`update public.subscriptions set current_period_start = now() - interval '3 days', current_period_end = now() - interval '1 day' where user_id = $1`, [u])
            await grant(u, 'cs_2')
            expect(await pp(u, `current_period_start = now() and current_period_end = now() + interval '1 month'`)).toBe(true)
        }))
        // F-NEW-37 (spec needed): remaining prepaid time is not credited back
        it('DB-BILL-30 characterization: card over live PromptPay cancels it, a later PromptPay payment restarts from now', run(async () => {
            const u = await mkUser('a'); await grant(u, 'cs_1', 6)
            await up(u, 'sub_1')
            expect(await pp(u, `status = 'canceled'`)).toBe(true)
            await up(u, 'sub_1', 'canceled')
            await grant(u, 'cs_2', 1)
            expect(await pp(u, `current_period_end = now() + interval '1 month'`)).toBe(true)
        }))
    })

    describe('refund', () => {
        // F-NEW-55 (spec needed): months are subtracted from whatever period is current
        it.fails('DB-BILL-31 refunding an already used-up purchase keeps the time of a later purchase', run(async () => {
            const u = await mkUser('a'); await grant(u, 'cs_old')
            await q(`update public.subscriptions set current_period_start = now() - interval '40 days', current_period_end = now() - interval '10 days' where user_id = $1`, [u])
            await grant(u, 'cs_new')
            await revoke('cs_old')
            expect(await planOf(u)).toBe(await d.planId('creator_plus'))
        }))
    })

    describe('concurrent payments (commits real rows, cleans up in finally)', () => {
        // Both calls read current_period_end without a lock; the second overwrites the first one's extension.
        type Race = { payments: number; months3: boolean }
        let race: Promise<Race> | null = null
        async function runRace(): Promise<Race> {
            const [c1, c2] = [await newClient(), await newClient()]
            let u = ''
            try {
                u = await mkUser('rc')
                await grant(u, `cs_base_${u}`)                     // committed: 1 month
                await c1.query('begin'); await c2.query('begin')
                await c1.query(GRANT, [u, `cs_a_${u}`, 1])
                const second = c2.query(GRANT, [u, `cs_b_${u}`, 1]) // waits for c1
                await new Promise((r) => setTimeout(r, 500))
                await c1.query('commit'); await second; await c2.query('commit')
                const r = (await q(
                    `select (select count(*)::int from public.billing_payments where user_id = $1 and kind = 'period') as payments,
                            current_period_end > now() + interval '75 days' as months3
                       from public.subscriptions where user_id = $1`, [u])).rows[0]
                return { payments: r.payments, months3: r.months3 }
            } finally {
                for (const c of [c1, c2]) { await c.query('rollback').catch(() => { }); await c.end() }
                if (u) await q('delete from auth.users where id = $1', [u]).catch(() => { })
            }
        }
        it('DB-BILL-32 harness sanity: three payments are recorded', async () => {
            if (!(await d.planId('creator_plus'))) return
            race ??= runRace()
            expect((await race).payments).toBe(3)
        }, 20_000)
        // F-NEW-52: remove .fails once billing_grant_period takes a per-user lock
        it.fails('DB-BILL-33 two payments at the same moment both extend the period (3 months in total)', async () => {
            race ??= runRace()
            expect((await race).months3).toBe(true)
        }, 20_000)
    })
})