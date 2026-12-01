// apps/web/tests/db/privileges-extra.db.test.ts   P0  (not yet run against a real DB)
// Covers functions/tables added by sec_p2, billing_stripe, entitlements_*, engagement, sec_p3 that privileges.db.test.ts does not list.
// Run: SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm vitest run --project db
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb, fnPrivs } from './_helpers'

type Want = { anon?: boolean; auth?: boolean; svc?: boolean }

describe.skipIf(!DB_URL)('DB privileges (extra): sec_p2 / billing / engagement / entitlements (DB-PRIV-2x)', () => {
    const d = useDb()
    async function expectExec(name: string, want: Want) {
        const rows = await fnPrivs(d.client, name)
        expect(rows.length, `function public.${name} not found`).toBeGreaterThan(0)
        for (const r of rows) {
            if (want.anon !== undefined) expect(r.anon, `${r.sig} anon`).toBe(want.anon)
            if (want.auth !== undefined) expect(r.auth, `${r.sig} authenticated`).toBe(want.auth)
            if (want.svc !== undefined) expect(r.svc, `${r.sig} service_role`).toBe(want.svc)
        }
    }

    it.each(['record_view_svc', 'record_share_svc', 'create_share_link_svc', 'billing_upsert_subscription', 'billing_grant_period', 'billing_revoke_period', 'share_rate_hit', '_plan_of', '_entitlement'])(
        'DB-PRIV-20 %s: service_role only (webhook / server routes)', (n) => expectExec(n, { anon: false, auth: false, svc: true }))

    it('DB-PRIV-21 _as_user (identity switch) is callable by nobody, not even service_role (only the definer wrappers)', () =>
        expectExec('_as_user', { anon: false, auth: false, svc: false }))

    it.each(['set_article_like', 'set_article_save', 'set_follow', 'viewer_article_state', 'viewer_follows', 'has_feature', 'feature_limit', 'can_add', 'my_entitlements'])(
        'DB-PRIV-22 %s: authenticated only (anon cannot execute)', (n) => expectExec(n, { anon: false, auth: true }))

    it.each(['articles_validate_media', 'users_validate_links', 'articles_entitlement_guard', 'entitlement_value_check', '_rl_over'])(
        'DB-PRIV-23 trigger/helper %s is not an RPC', (n) => expectExec(n, { anon: false, auth: false }))

    // sec_p3 legacy functions: red here means a later migration re-created them with open grants
    it.each(['approve_music_suggestion', 'reject_music_suggestion', 'moderate_article', 'resolve_report'])(
        'DB-PRIV-24 legacy %s is closed to clients', (n) => expectExec(n, { anon: false, auth: false }))

    it.each(['ai_cache', 'rate_limits', 'events', 'reserved_names'])('DB-PRIV-25 %s: anon/authenticated cannot SELECT (entitlements_enforcement 1)', async (t) => {
        for (const role of ['anon', 'authenticated']) {
            const { rows } = await d.q('select has_table_privilege($1, $2, $3) as ok', [role, `public.${t}`, 'SELECT'])
            expect(rows[0].ok, `${role} ${t}`).toBe(false)
        }
    })

    it.each(['moderation_log', 'user_settings', 'user_mood_affinity', 'reports', 'music_suggestions', 'article_daily_stats', 'book_domain_requests', 'saves', 'likes'])(
        'DB-PRIV-26 %s: anon cannot SELECT (sec_p3 5)', async (t) => {
            const { rows } = await d.q(`select has_table_privilege('anon', $1, 'SELECT') as ok`, [`public.${t}`])
            expect(rows[0].ok).toBe(false)
        })

    it.each(['billing_customers', 'billing_payments', 'subscriptions'])('DB-PRIV-27 %s: no client can read others\' rows', async (t) => {
        await d.inTx(async () => {
            const [a, b] = [await d.mkUser('a'), await d.mkUser('b')]
            if (t === 'billing_customers') await d.q(
                `insert into public.billing_customers(user_id, stripe_customer_id) values ($1::uuid, $2)`, [a, `cus_dbt_${a}`])
            if (t === 'billing_payments') await d.q(
                `insert into public.billing_payments(provider, ref, user_id, kind) values ('stripe_promptpay', $2, $1::uuid, 'period')`, [a, `cs_dbt_${a}`])
            if (t === 'subscriptions') await d.grantPlus(a)
            expect(await d.visibleRows(b, t, `user_id = '${a}'`)).toBe(0)
            expect(await d.visibleRows(null, t, `user_id = '${a}'`)).toBe(0)
        })
    })
})