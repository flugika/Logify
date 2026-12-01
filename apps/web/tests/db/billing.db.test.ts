// apps/web/tests/db/billing.db.test.ts   P0  (not yet run against a real DB)
// 20261120000000_billing_stripe.sql + billing_revoke_period (sec_p2) + _plan_of resolver (entitlements_core).
// Functions are called as postgres (their privileges are covered by privileges-extra.db.test.ts DB-PRIV-20).
// it.fails = DB differs from the rule in the title (docs/test-findings-batch4.md F-B4-07/08).
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

const DAY = 864e5
const iso = (ms: number) => new Date(ms).toISOString()

describe.skipIf(!DB_URL)('DB billing (DB-BILL)', () => {
    const d = useDb()
    const { q, inTx, mkUser, attempt } = d
    const run = (fn: (ctx: { skip: () => void }) => Promise<void>) => (ctx: { skip: () => void }) => inTx(async () => {
        if (!(await d.planId('creator_plus'))) ctx.skip()
        await fn(ctx)
    })

    type Up = { plan?: string; start?: string | null; end?: string | null; cancel?: boolean | null; provider?: string }
    const up = (u: string, ref: string, status = 'active', o: Up = {}) => q(
        `select public.billing_upsert_subscription($1::uuid, $2, $3, $4, $5, now(), $6::timestamptz, $7::timestamptz, $8::boolean) as id`,
        [u, o.provider ?? 'stripe', ref, o.plan ?? 'creator_plus', status,
            o.start === undefined ? iso(Date.now() - DAY) : o.start, o.end === undefined ? iso(Date.now() + 30 * DAY) : o.end, o.cancel ?? false])
    const grant = async (u: string, ref: string, months: number, amount: number | null = 9900, cur: string | null = 'thb') =>
        (await q('select public.billing_grant_period($1::uuid, $2, $3, $4::int, $5::int, $6) as r', [u, 'creator_plus', ref, months, amount, cur])).rows[0].r
    const revoke = async (ref: string) => (await q('select public.billing_revoke_period($1) as r', [ref])).rows[0].r
    const planOf = async (u: string) => (await q('select public._plan_of($1::uuid) as p', [u])).rows[0].p as number
    const subs = async (u: string) => (await q('select * from public.subscriptions where user_id = $1 order by created_at', [u])).rows
    const ppSql = async (u: string, cond: string) =>
        (await q(`select (${cond}) as ok from public.subscriptions where user_id = $1 and provider = 'stripe_promptpay'`, [u])).rows[0].ok as boolean
    const ppRow = async (u: string) => (await q(`select * from public.subscriptions where user_id = $1 and provider = 'stripe_promptpay'`, [u])).rows[0]

    describe('billing_upsert_subscription (card)', () => {
        it('DB-BILL-01 creates an active row; Plus resolves; same call twice is idempotent (one row, same id)', run(async () => {
            const u = await mkUser('a')
            const id1 = (await up(u, 'sub_1')).rows[0].id; const id2 = (await up(u, 'sub_1')).rows[0].id
            expect(id2).toBe(id1)
            expect(await subs(u)).toHaveLength(1)
            expect(await planOf(u)).toBe(await d.planId('creator_plus'))
        }))
        it('DB-BILL-02 unknown plan -> plan_not_found; period_end <= period_start -> bad_period', run(async () => {
            const u = await mkUser('a')
            await expect(attempt(() => up(u, 'sub_1', 'active', { plan: 'nope' }))).rejects.toThrow(/plan_not_found/)
            const t = iso(Date.now())
            await expect(attempt(() => up(u, 'sub_1', 'active', { start: t, end: t }))).rejects.toThrow(/bad_period/)
        }))
        it('DB-BILL-03 a new live Stripe subscription cancels the previous live Stripe row (one live per user)', run(async () => {
            const u = await mkUser('a')
            await up(u, 'sub_1'); await up(u, 'sub_2')
            const m = Object.fromEntries((await subs(u)).map((r) => [r.provider_subscription_id, r.status]))
            expect(m).toEqual({ sub_1: 'canceled', sub_2: 'active' })
        }))
        // F-B4-07: the comment promises not to touch manual/staff grants, but subscriptions_one_live_per_user then makes the INSERT fail (23505)
        it.fails('DB-BILL-04 a card subscription can be recorded for a user who already has a live manual/staff grant', run(async () => {
            const u = await mkUser('a')
            await q(`insert into public.subscriptions(user_id, plan_id, status, provider) select $1, id, 'active', null from public.plans where key = 'creator_plus'`, [u])
            await expect(up(u, 'sub_1')).resolves.toBeTruthy()
        }))
        it.each(['incomplete', 'incomplete_expired', 'unpaid', 'paused'])(
            'DB-BILL-05 Stripe status %s is not a valid DB status (23514): webhook.ts must map it (IT-HOOK)', async (st) => inTx(async () => {
                if (!(await d.planId('creator_plus'))) return
                const u = await mkUser('a')
                await expect(up(u, 'sub_1', st)).rejects.toMatchObject({ code: '23514' })
            }))
        it('DB-BILL-06 past_due: 5-day grace, kept while past_due, cleared on active; resolver honours grace then falls back to free', run(async () => {
            const u = await mkUser('a'); const plus = await d.planId('creator_plus'); const free = await d.planId('free')
            await up(u, 'sub_1', 'past_due')
            const g = (await q(`select extract(epoch from (grace_until - now())) / 86400 as days from public.subscriptions where user_id = $1`, [u])).rows[0].days
            expect(Number(g)).toBeGreaterThan(4.99); expect(Number(g)).toBeLessThan(5.01)
            expect(await planOf(u)).toBe(plus)
            await q(`update public.subscriptions set grace_until = now() + interval '1 hour' where user_id = $1`, [u])
            await up(u, 'sub_1', 'past_due')
            expect((await q(`select (grace_until < now() + interval '2 hours') as kept from public.subscriptions where user_id = $1`, [u])).rows[0].kept).toBe(true)
            await q(`update public.subscriptions set grace_until = now() - interval '1 minute' where user_id = $1`, [u])
            expect(await planOf(u)).toBe(free)
            await up(u, 'sub_1', 'active')
            expect((await subs(u))[0].grace_until).toBeNull()
        }))
        it('DB-BILL-07 canceled, or active with a period that already ended, resolves to free', run(async () => {
            const [u1, u2] = [await mkUser('a'), await mkUser('b')]; const free = await d.planId('free')
            await up(u1, 'sub_1', 'canceled'); expect(await planOf(u1)).toBe(free)
            await up(u2, 'sub_2', 'active', { start: iso(Date.now() - 2 * DAY), end: iso(Date.now() - DAY) }); expect(await planOf(u2)).toBe(free)
        }))
        it('DB-BILL-08 cancel_at_period_end is stored; null means false', run(async () => {
            const u = await mkUser('a')
            await up(u, 'sub_1', 'active', { cancel: true }); expect((await subs(u))[0].cancel_at_period_end).toBe(true)
            await up(u, 'sub_1', 'active', { cancel: null }); expect((await subs(u))[0].cancel_at_period_end).toBe(false)
        }))
        // F-B4-08: _plan_of treats current_period_end NULL as "forever". Stripe's newer API versions moved current_period_end to the items:
        // a webhook that reads the old field would send NULL here and grant Plus for life.
        it.fails('DB-BILL-09 an active card subscription without a period end is rejected', run(async () => {
            const u = await mkUser('a')
            await expect(up(u, 'sub_1', 'active', { start: null, end: null })).rejects.toBeTruthy()
        }))
    })

    describe('billing_grant_period (PromptPay)', () => {
        it.each([null, 0, 37, -1])('DB-BILL-10 months=%j -> bad_months', async (m) => inTx(async () => {
            if (!(await d.planId('creator_plus'))) return
            const u = await mkUser('a')
            await expect(grant(u, 'cs_1', m as number)).rejects.toThrow(/bad_months/)
        }))
        it('DB-BILL-11 first grant: active row for user:<uid>, ends exactly N months from now, payment recorded', run(async () => {
            const u = await mkUser('a')
            const r = await grant(u, 'cs_1', 3, 29700, 'thb')
            expect(r.ok).toBe(true)
            const row = await ppRow(u)
            expect(row.status).toBe('active'); expect(row.provider_subscription_id).toBe(`user:${u}`)
            // compare inside SQL: JS Dates drop microseconds, now() is the same instant for the whole transaction
            expect(await ppSql(u, `current_period_end = now() + make_interval(months => 3)`)).toBe(true)
            const pay = (await q(`select * from public.billing_payments where provider = 'stripe_promptpay' and ref = 'cs_1'`)).rows[0]
            expect(pay).toMatchObject({ kind: 'period', months: 3, amount_minor: 29700, currency: 'thb', user_id: u })
        }))
        it('DB-BILL-12 same checkout session twice -> { duplicate: true }, end date and payment rows unchanged', run(async () => {
            const u = await mkUser('a')
            await grant(u, 'cs_1', 1); const before = (await ppRow(u)).current_period_end
            expect(await grant(u, 'cs_1', 1)).toEqual({ duplicate: true })
            expect((await ppRow(u)).current_period_end).toEqual(before)
            expect((await q('select count(*)::int as n from public.billing_payments where user_id = $1', [u])).rows[0].n).toBe(1)
        }))
        it('DB-BILL-13 buying again before expiry extends from the existing end (stacks)', run(async () => {
            const u = await mkUser('a')
            await grant(u, 'cs_1', 1)
            await grant(u, 'cs_2', 2)
            expect(await ppSql(u, `current_period_end = (now() + make_interval(months => 1)) + make_interval(months => 2)`)).toBe(true)
            expect((await subs(u)).filter((r) => r.provider === 'stripe_promptpay')).toHaveLength(1)
        }))
        it('DB-BILL-14 boundaries: 1 and 36 months accepted; defaults amount=0, currency=thb when null', run(async () => {
            const u = await mkUser('a')
            expect((await grant(u, 'cs_1', 1, null, null)).ok).toBe(true)
            expect((await grant(u, 'cs_2', 36)).ok).toBe(true)
            expect((await q(`select amount_minor, currency from public.billing_payments where ref = 'cs_1'`)).rows[0]).toEqual({ amount_minor: 0, currency: 'thb' })
        }))
        it('DB-BILL-15 user with a live card subscription: payment is booked as unapplied, nothing is extended', run(async () => {
            const u = await mkUser('a'); await up(u, 'sub_1')
            expect(await grant(u, 'cs_1', 1)).toEqual({ unapplied: true })
            expect((await q(`select kind from public.billing_payments where ref = 'cs_1'`)).rows[0].kind).toBe('unapplied')
            expect(await ppRow(u)).toBeUndefined()
        }))
        it('DB-BILL-16 after the old PromptPay period expired, a new payment restarts from now and re-activates the row', run(async () => {
            const u = await mkUser('a')
            await grant(u, 'cs_1', 1)
            await q(`update public.subscriptions set status = 'expired', current_period_start = now() - interval '3 days', current_period_end = now() - interval '1 day' where user_id = $1`, [u])
            await grant(u, 'cs_2', 1)
            expect((await ppRow(u)).status).toBe('active')
            expect(await ppSql(u, `current_period_start = now() and current_period_end = now() + interval '1 month'`)).toBe(true)
        }))
        it('DB-BILL-17 unknown plan -> plan_not_found; unknown user -> FK error (webhook must not treat it as duplicate)', run(async () => {
            const u = await mkUser('a')
            await expect(attempt(() => q(`select public.billing_grant_period($1::uuid, 'nope', 'cs_1', 1, 0, 'thb')`, [u]))).rejects.toThrow(/plan_not_found/)
            await expect(attempt(() => grant('00000000-0000-4000-8000-000000000000', 'cs_2', 1))).rejects.toMatchObject({ code: '23503' })
        }))
    })

    describe('billing_revoke_period (refund)', () => {
        it('DB-BILL-18 unknown ref -> { not_found: true }', run(async () => {
            expect(await revoke('cs_missing')).toEqual({ not_found: true })
        }))
        it('DB-BILL-19 refund removes exactly that purchase\'s months; reaching "now" expires the row', run(async () => {
            const u = await mkUser('a')
            await grant(u, 'cs_1', 1); await grant(u, 'cs_2', 1)         // end = now + 2 months
            expect(await revoke('cs_2')).toEqual({ ok: true, applied: true })
            expect((await ppRow(u)).status).toBe('active')
            // month arithmetic clamps at month end, so assert a range instead of an exact instant
            expect(await ppSql(u, `current_period_end between now() + interval '27 days' and now() + interval '32 days'`)).toBe(true)
            expect(await revoke('cs_1')).toEqual({ ok: true, applied: true })
            expect((await ppRow(u)).status).toBe('expired')
            expect(await planOf(u)).toBe(await d.planId('free'))
        }))
        it('DB-BILL-20 refunding twice -> { duplicate: true }; payment kind = refunded', run(async () => {
            const u = await mkUser('a'); await grant(u, 'cs_1', 1)
            await revoke('cs_1')
            expect(await revoke('cs_1')).toEqual({ duplicate: true })
            expect((await q(`select kind from public.billing_payments where ref = 'cs_1'`)).rows[0].kind).toBe('refunded')
        }))
        it('DB-BILL-21 refunding an unapplied payment changes no subscription', run(async () => {
            const u = await mkUser('a'); await up(u, 'sub_1'); await grant(u, 'cs_1', 1)
            const before = await subs(u)
            expect(await revoke('cs_1')).toEqual({ ok: true, applied: false })
            expect(await subs(u)).toEqual(before)
        }))
        it('DB-BILL-22 refund when the subscription row is gone -> applied:false (no crash)', run(async () => {
            const u = await mkUser('a'); await grant(u, 'cs_1', 1)
            await q(`delete from public.subscriptions where user_id = $1`, [u])
            expect(await revoke('cs_1')).toEqual({ ok: true, applied: false })
        }))
    })

    describe('tables', () => {
        it('DB-BILL-23 billing_payments.kind accepts period/unapplied/refunded only', run(async () => {
            const u = await mkUser('a')
            for (const k of ['period', 'unapplied', 'refunded'])
                await q(`insert into public.billing_payments(provider, ref, user_id, kind) values ('stripe_promptpay', $2, $1, $2)`, [u, k])
            await expect(q(`insert into public.billing_payments(provider, ref, user_id, kind) values ('stripe_promptpay', 'x', $1, 'bogus')`, [u]))
                .rejects.toMatchObject({ code: '23514' })
        }))
        it('DB-BILL-24 one Stripe customer id cannot belong to two users', run(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await q(`insert into public.billing_customers(user_id, stripe_customer_id) values ($1, 'cus_dup')`, [a])
            await expect(q(`insert into public.billing_customers(user_id, stripe_customer_id) values ($1, 'cus_dup')`, [b])).rejects.toMatchObject({ code: '23505' })
        }))
    })
})