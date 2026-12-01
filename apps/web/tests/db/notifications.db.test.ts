// apps/web/tests/db/notifications.db.test.ts   P1  (not yet run against a real DB)
// 20261124000000_notifications.sql: _notify grouping / dedupe / prefs, like + follow + subscription triggers, notif_* RPCs,
// push_subscribe, staff counts + push collect, claim, purge, privileges.
// Report / article-hidden triggers are in reports.db.test.ts; music + support triggers need fixtures (see test-findings-batch7.md).
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding.
import { describe, it, expect } from 'vitest'
import { DB_URL, fnPrivs, useDb } from './_helpers'
import { makeAct } from './_act'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!DB_URL)('DB notifications (DB-NOTIF)', () => {
    const d = useDb()
    const { q, inTx, mkUser, mkArticle, attempt } = d
    const act = makeAct(q)

    const like = (u: string, art: string) => q('insert into public.likes(user_id, article_id) values ($1, $2)', [u, art])
    const notifs = async (uid: string) => (await q('select * from public.notifications where recipient_id = $1 order by created_at, id', [uid])).rows
    const only = async (uid: string) => { const r = await notifs(uid); expect(r).toHaveLength(1); return r[0] }
    const ins = async (uid: string, o: { type?: string; group?: string; updated?: string | null; read?: string | null; due?: string | null; count?: number } = {}) =>
        (await q(
            `insert into public.notifications(recipient_id, type, group_key, updated_at, read_at, push_due_at, event_count)
             values ($1, $2, $3, coalesce($4::timestamptz, now()), $5::timestamptz, $6::timestamptz, $7) returning id`,
            [uid, o.type ?? 'like', o.group ?? `g:${Math.random().toString(36).slice(2)}`, o.updated ?? null, o.read ?? null, o.due ?? null, o.count ?? 1])).rows[0].id as string
    const sql1 = async (sql: string, p: unknown[] = []) => (await q(sql, p)).rows[0]
    const list = (uid: string, limit: number | null = 20, before: string | null = null, unread = false) =>
        act(uid, async () => (await q('select public.notif_list($1::int, $2::timestamptz, $3::boolean) as r', [limit, before, unread])).rows[0].r)

    describe('privileges', () => {
        const check = async (name: string, want: { anon?: boolean; auth?: boolean; svc?: boolean }) => {
            const rows = await fnPrivs(d.client, name)
            expect(rows.length, `function public.${name} not found`).toBeGreaterThan(0)
            for (const r of rows) {
                if (want.anon !== undefined) expect(r.anon, `${r.sig} anon`).toBe(want.anon)
                if (want.auth !== undefined) expect(r.auth, `${r.sig} authenticated`).toBe(want.auth)
                if (want.svc !== undefined) expect(r.svc, `${r.sig} service_role`).toBe(want.svc)
            }
        }
        it.each(['notify_svc', 'staff_push_collect', 'notif_push_claim', 'notif_purge'])('DB-NOTIF-01 %s: service_role only', (n) => check(n, { anon: false, auth: false, svc: true }))
        it.each(['_notify', '_notify_safe', '_staff_counts', 'trg_notify_like', 'trg_notify_follow', 'trg_notify_music', 'trg_notify_report', 'trg_notify_article_hidden', 'trg_notify_support', 'trg_notify_subscription'])(
            'DB-NOTIF-01 %s: not an RPC', (n) => check(n, { anon: false, auth: false }))
        it.each(['notif_list', 'notif_unread_count', 'notif_mark_read', 'notif_mark_all_read', 'notif_prefs_get', 'notif_pref_set', 'push_subscribe', 'push_unsubscribe', 'staff_queue_counts'])(
            'DB-NOTIF-01 %s: signed-in users only', (n) => check(n, { anon: false, auth: true }))

        it('DB-NOTIF-02 clients cannot write any notification table; anon cannot read them', async () => {
            for (const t of ['notifications', 'notification_seen', 'notification_prefs', 'push_subscriptions', 'staff_push_state'])
                for (const role of ['anon', 'authenticated']) for (const p of ['INSERT', 'UPDATE', 'DELETE'])
                    expect((await sql1('select has_table_privilege($1, $2, $3) as ok', [role, `public.${t}`, p])).ok, `${role} ${p} ${t}`).toBe(false)
            for (const t of ['notification_seen', 'notification_prefs', 'push_subscriptions', 'staff_push_state'])
                expect((await sql1('select has_table_privilege($1, $2, $3) as ok', ['authenticated', `public.${t}`, 'SELECT'])).ok, `auth SELECT ${t}`).toBe(false)
            expect((await sql1(`select has_table_privilege('anon', 'public.notifications', 'SELECT') as ok`)).ok).toBe(false)
        })
        it('DB-NOTIF-03 authenticated can read only the id and recipient_id columns (Realtime), never payload / actors; own rows only', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]; await ins(a)
            for (const [c, want] of [['id', true], ['recipient_id', true], ['payload', false], ['actors', false], ['push_due_at', false]] as const)
                expect((await sql1(`select has_column_privilege('authenticated', 'public.notifications', $1, 'SELECT') as ok`, [c])).ok, c).toBe(want)
            expect(await d.visibleRows(a, 'notifications', `recipient_id = '${a}'`)).toBe(1)
            expect(await d.visibleRows(b, 'notifications', `recipient_id = '${a}'`)).toBe(0)
            await expect(attempt(() => act(a, () => q('select payload from public.notifications')))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-NOTIF-04 notifications is in the supabase_realtime publication (the migration swallows a failure here)', async (ctx) => {
            if (!(await sql1(`select 1 as x from pg_publication where pubname = 'supabase_realtime'`))) ctx.skip()
            expect(await sql1(`select 1 as x from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'`)).toBeTruthy()
        })
    })

    describe('like trigger + _notify core', () => {
        it('DB-NOTIF-10 a like notifies the author: grouped row, actor, target, payload cut at 80, low priority, push 10 min after the first event', () => inTx(async () => {
            const [a, l] = [await mkUser('a'), await mkUser('l')]; const art = await mkArticle(a)
            await q(`update public.articles set title = $2 where id = $1`, [art, 'T'.repeat(120)])
            await like(l, art)
            const n = await only(a)
            expect(n).toMatchObject({ type: 'like', group_key: `like:${art}`, event_count: 1, actors: [l], target_type: 'article', target_id: art, priority: 'low', push_window_sec: 600, read_at: null })
            expect(n.payload.title).toHaveLength(80); expect(n.payload.slug).toBeTruthy()
            expect((await sql1('select (push_due_at = now() + make_interval(secs => 600)) as ok from public.notifications where id = $1', [n.id])).ok).toBe(true)
        }))
        it.each([['own like', 'self'], ['draft article', 'draft'], ['deleted article', 'deleted'], ['deleted recipient', 'gone']])('DB-NOTIF-11 no notification for: %s', async (_n, kind) => inTx(async () => {
            const [a, l] = [await mkUser('a'), await mkUser('l')]
            const art = await mkArticle(a, kind === 'draft' ? { status: 'draft' } : kind === 'deleted' ? { deleted: true } : {})
            if (kind === 'gone') await q('update public.users set deleted_at = now() where id = $1', [a])
            await like(kind === 'self' ? a : l, art)
            expect(await notifs(a)).toHaveLength(0)
        }))
        it('DB-NOTIF-12 more likers fold into the same row: count grows, actors = 3 newest first, the push time does not move', () => inTx(async () => {
            const a = await mkUser('a'); const art = await mkArticle(a)
            const ls = await Promise.all(['1', '2', '3', '4'].map((t) => mkUser(`l${t}`)))
            await like(ls[0], art); const first = await only(a)
            for (const l of ls.slice(1)) await like(l, art)
            const n = await only(a)
            expect(n.event_count).toBe(4); expect(n.actors).toEqual([ls[3], ls[2], ls[1]])
            expect(n.push_due_at).toEqual(first.push_due_at)
        }))
        it('DB-NOTIF-13 like - unlike - like by the same person does not count twice (notification_seen)', () => inTx(async () => {
            const [a, l] = [await mkUser('a'), await mkUser('l')]; const art = await mkArticle(a)
            await like(l, art); await q('delete from public.likes where user_id = $1 and article_id = $2', [l, art]); await like(l, art)
            expect((await only(a)).event_count).toBe(1)
        }))
        it('DB-NOTIF-14 once read, the next like starts a new unread row (the old one stays)', () => inTx(async () => {
            const [a, l1, l2] = [await mkUser('a'), await mkUser('l1'), await mkUser('l2')]; const art = await mkArticle(a)
            await like(l1, art); await q('update public.notifications set read_at = now() where recipient_id = $1', [a])
            await like(l2, art)
            const rows = await notifs(a)
            expect(rows).toHaveLength(2)
            // both rows share the same now() inside the transaction, so created_at cannot order them: compare read first, unread second
            expect(rows.map((r) => [r.event_count, r.read_at !== null]).sort((x, y) => Number(y[1]) - Number(x[1]))).toEqual([[1, true], [1, false]])
        }))
        it('DB-NOTIF-15 preferences: in_app=false -> nothing stored; push=false -> stored without a push time; other types unaffected', () => inTx(async () => {
            const [a, b, l] = [await mkUser('a'), await mkUser('b'), await mkUser('l')]; const [art, art2] = [await mkArticle(a), await mkArticle(b)]
            await q(`insert into public.notification_prefs(user_id, type, in_app, push) values ($1, 'like', false, true), ($2, 'like', true, false)`, [a, b])
            await like(l, art); await like(l, art2)
            expect(await notifs(a)).toHaveLength(0)
            const nb = await only(b); expect(nb.push_due_at).toBeNull()
        }))
        it('DB-NOTIF-16 after a push was claimed, the next event waits for the cooldown (pushed_at + window); claim marks and returns exactly the due, unread rows', () => inTx(async () => {
            const [a, l1, l2] = [await mkUser('a'), await mkUser('l1'), await mkUser('l2')]; const art = await mkArticle(a)
            await like(l1, art); const n = await only(a)
            const readDue = await ins(a, { read: '2026-01-01', due: '2026-01-01' }); const future = await ins(a, { due: '2099-01-01' })
            await q(`update public.notifications set push_due_at = now() - interval '1 minute' where id = $1`, [n.id])
            const claimed = await act('service', async () => (await q('select public.notif_push_claim(200) as r')).rows[0].r as any[])
            const mine = claimed.filter((c) => [n.id, readDue, future].includes(c.id))
            expect(mine).toHaveLength(1)
            expect(mine[0]).toMatchObject({ id: n.id, recipient_id: a, type: 'like', count: 1, target_id: art })
            expect(mine[0].actor_name).toBeTruthy()
            const after = await sql1('select pushed_at, push_due_at, pushed_count from public.notifications where id = $1', [n.id])
            expect(after.pushed_at).toBeTruthy(); expect(after.push_due_at).toBeNull(); expect(after.pushed_count).toBe(1)
            await like(l2, art)
            expect((await sql1(`select (push_due_at = pushed_at + make_interval(secs => 600)) as ok, event_count from public.notifications where id = $1`, [n.id]))).toMatchObject({ ok: true, event_count: 2 })
        }))
        it('DB-NOTIF-17 a follow notifies the followed user (group "follow", 15 min window)', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await q('insert into public.follows(follower_id, following_id) values ($1, $2)', [a, b])
            expect(await only(b)).toMatchObject({ type: 'follow', group_key: 'follow', actors: [a], target_type: 'user', target_id: a, push_window_sec: 900 })
        }))
        it('DB-NOTIF-18 notify_svc never throws: bad type / group over 120 / payload over 1 KB / self / null recipient store nothing; a valid call stores a row', () => inTx(async () => {
            const [a, x] = [await mkUser('a'), await mkUser('x')]
            const call = (o: { to?: string | null; type?: string; group?: string; actor?: string | null; payload?: unknown }) => act('service', () =>
                q(`select public.notify_svc($1::uuid, $2, $3, $4::uuid, null, null, $5::jsonb, 0, 'normal')`, [o.to === undefined ? a : o.to, o.type ?? 'sub_past_due', o.group ?? 'g1', o.actor ?? null, JSON.stringify(o.payload ?? {})]))
            await call({ type: 'Bad-Type' }); await call({ group: 'g'.repeat(121) }); await call({ payload: { x: 'y'.repeat(1100) } })
            await call({ actor: a }); await call({ to: null })
            expect(await notifs(a)).toHaveLength(0)
            await call({ group: 'ok', actor: x, payload: { k: 'v' } })
            expect(await only(a)).toMatchObject({ type: 'sub_past_due', group_key: 'ok', actors: [x], payload: { k: 'v' } })
        }))
    })

    describe('subscription triggers', () => {
        it('DB-NOTIF-20 a live Plus subscription -> sub_activated (high); past_due -> sub_past_due; a plain re-sync stays quiet', async (ctx) => inTx(async () => {
            if (!(await d.planId('creator_plus'))) ctx.skip()
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await d.grantPlus(a)
            expect(await only(a)).toMatchObject({ type: 'sub_activated', priority: 'high', target_type: 'subscription' })
            const up = (u: string, st: string) => q(`select public.billing_upsert_subscription($1::uuid, 'stripe', 'sub_n', 'creator_plus', $2, now(), now() - interval '1 day', now() + interval '30 days', false)`, [u, st])
            await up(b, 'active'); await up(b, 'past_due'); await up(b, 'past_due')
            const types = (await notifs(b)).map((r) => r.type).sort()
            expect(types).toEqual(['sub_activated', 'sub_past_due'])
        }))
    })

    describe('inbox RPCs', () => {
        it('DB-NOTIF-30 notif_list: newest first, unread count, actor fields limited to id / pen_name / username, other users see nothing', () => inTx(async () => {
            const [a, b, x] = [await mkUser('a'), await mkUser('b'), await mkUser('x')]
            await ins(a, { updated: '2026-01-01' }); const n2 = await ins(a, { updated: '2026-02-01', read: '2026-02-02' })
            await q('update public.notifications set actors = $2::uuid[] where id = $1', [n2, [x]])
            const r = await list(a)
            expect(r.items.map((i: any) => i.read)).toEqual([true, false]); expect(r.unread).toBe(1); expect(r.has_more).toBe(false)
            expect(Object.keys(r.items[0].actors[0]).sort()).toEqual(['id', 'pen_name', 'username'])
            expect((await list(b)).items).toEqual([])
        }))
        it('DB-NOTIF-31 notif_list: limit clamped to 1..50, has_more, cursor and unread filter', () => inTx(async () => {
            const a = await mkUser('a')
            await q(`insert into public.notifications(recipient_id, type, group_key, updated_at)
                     select $1::uuid, 'like', 'g' || i, now() - make_interval(mins => i) from generate_series(1, 55) i`, [a])
            expect((await list(a, 1000)).items).toHaveLength(50); expect((await list(a, 1000)).has_more).toBe(true)
            expect((await list(a, 0)).items).toHaveLength(1); expect((await list(a, -3)).items).toHaveLength(1); expect((await list(a, null)).items).toHaveLength(20)
            const page1 = await list(a, 10); const cursor = page1.items.at(-1).at
            const page2 = await list(a, 10, cursor)
            expect(page2.items).toHaveLength(10)
            expect(new Set([...page1.items, ...page2.items].map((i: any) => i.id)).size).toBe(20)
            await q(`update public.notifications set read_at = now() where recipient_id = $1 and group_key <> 'g1'`, [a])
            expect((await list(a, 20, null, true)).items).toHaveLength(1)
        }))
        it('DB-NOTIF-32 anon cannot call the inbox RPCs', async () => inTx(async () => {
            await expect(attempt(() => act(null, () => q('select public.notif_list(20, null, false)')))).rejects.toMatchObject({ code: '42501' })
            await expect(attempt(() => act(null, () => q('select public.notif_unread_count()')))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-NOTIF-33 mark read: only your own rows, returns the count, clears the push time; mark all; unread count follows', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            const [n1, n2, nb] = [await ins(a, { due: '2099-01-01' }), await ins(a), await ins(b)]
            expect(await act(a, async () => (await q('select public.notif_mark_read($1::uuid[]) as n', [[n1, nb]])).rows[0].n)).toBe(1)
            expect(await sql1('select read_at is not null as r, push_due_at from public.notifications where id = $1', [n1])).toEqual({ r: true, push_due_at: null })
            expect((await sql1('select read_at from public.notifications where id = $1', [nb])).read_at).toBeNull()
            expect(await act(a, async () => (await q('select public.notif_unread_count() as n')).rows[0].n)).toBe(1)
            expect(await act(a, async () => (await q('select public.notif_mark_all_read() as n')).rows[0].n)).toBe(1)
            expect(await act(a, async () => (await q('select public.notif_mark_read(null) as n')).rows[0].n)).toBe(0)
            expect((await sql1('select read_at from public.notifications where id = $1', [n2])).read_at).toBeTruthy()
        }))
        it('DB-NOTIF-34 prefs: set / update / get; bad type refused; defaults to true when null', () => inTx(async () => {
            const a = await mkUser('a')
            await act(a, async () => { await q(`select public.notif_pref_set('follow', false, true)`); await q(`select public.notif_pref_set('follow', true, null)`); await q(`select public.notif_pref_set('like', false, false)`) })
            const got = await act(a, async () => (await q('select public.notif_prefs_get() as r')).rows[0].r as any[])
            expect(got.sort((x, y) => x.type.localeCompare(y.type))).toEqual([{ type: 'follow', in_app: true, push: true }, { type: 'like', in_app: false, push: false }])
            for (const bad of ['Bad', 'x', 'a'.repeat(41), 'with-dash'])
                await expect(attempt(() => act(a, () => q('select public.notif_pref_set($1, true, true)', [bad])))).rejects.toThrow(/bad_type/)
        }))
    })

    describe('push subscriptions', () => {
        const sub = (u: string, ep: string, p256 = 'k', auth = 'a') => act(u, () => q('select public.push_subscribe($1, $2, $3, $4)', [ep, p256, auth, 'UA']))
        const EP = (n: string) => `https://fcm.googleapis.com/fcm/send/${n}`
        it('DB-NOTIF-40 https only and at most 1000 characters; ua cut at 200', () => inTx(async () => {
            const a = await mkUser('a')
            await sub(a, EP('ok'))
            for (const bad of ['http://fcm.googleapis.com/x', 'ftp://x/y', 'javascript:alert(1)', `https://x.example/${'a'.repeat(1000)}`])
                await expect(attempt(() => sub(a, bad))).rejects.toThrow(/bad_endpoint/)
            await act(a, () => q(`select public.push_subscribe($1, 'k', 'a', $2)`, [EP('ua'), 'U'.repeat(300)]))
            expect((await sql1('select char_length(ua) as n from public.push_subscriptions where endpoint = $1', [EP('ua')])).n).toBe(200)
        }))
        it('DB-NOTIF-41 re-subscribing the same endpoint updates keys (one row); another account on the same device takes the endpoint over', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await sub(a, EP('dev'), 'k1', 'a1'); await sub(a, EP('dev'), 'k2', 'a2')
            expect((await q('select * from public.push_subscriptions where endpoint = $1', [EP('dev')])).rows).toMatchObject([{ user_id: a, p256dh: 'k2', auth: 'a2' }])
            await sub(b, EP('dev'))
            expect((await q('select user_id from public.push_subscriptions where endpoint = $1', [EP('dev')])).rows).toEqual([{ user_id: b }])
        }))
        it('DB-NOTIF-42 at most 10 devices per user: the oldest are pruned', () => inTx(async () => {
            const a = await mkUser('a')
            await q(`insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, created_at)
                     select $1::uuid, 'https://x.example/e' || i, 'k', 'a', now() - make_interval(days => 20 - i) from generate_series(1, 10) i`, [a])
            await sub(a, EP('newest'))
            const eps = (await q('select endpoint from public.push_subscriptions where user_id = $1', [a])).rows.map((r) => r.endpoint)
            expect(eps).toHaveLength(10); expect(eps).toContain(EP('newest')); expect(eps).not.toContain('https://x.example/e1')
        }))
        it('DB-NOTIF-43 rate limit 5 per minute per user', () => inTx(async () => {
            const a = await mkUser('a')
            await act(a, async () => {
                for (let i = 1; i <= 5; i++) await q('select public.push_subscribe($1, $2, $3, null)', [EP(`r${i}`), 'k', 'a'])
                await expect(attempt(() => q('select public.push_subscribe($1, $2, $3, null)', [EP('r6'), 'k', 'a']))).rejects.toThrow(/rate_limited/)
            })
        }))
        it('DB-NOTIF-44 unsubscribe removes only your own endpoint', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await sub(a, EP('mine')); await sub(b, EP('theirs'))
            await act(a, async () => { await q('select public.push_unsubscribe($1)', [EP('theirs')]); await q('select public.push_unsubscribe($1)', [EP('mine')]) })
            expect((await q('select user_id from public.push_subscriptions where endpoint = any($1)', [[EP('mine'), EP('theirs')]])).rows).toEqual([{ user_id: b }])
        }))
        // F-B7-01: the server (cron dispatch-push) POSTs to this URL; https alone still allows https://169.254.169.254 / internal hosts
        it('DB-NOTIF-45 endpoints that are not a known push service host are refused', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(sub(a, 'https://169.254.169.254/latest/meta-data')).rejects.toBeTruthy()
        }))
        it('DB-NOTIF-46 oversized key material (p256dh / auth) is refused', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(sub(a, EP('big'), 'k'.repeat(100_000), 'a'.repeat(100_000))).rejects.toBeTruthy()
        }))
        it('DB-NOTIF-47 look-alike hosts are refused; every real push service host is accepted', () => inTx(async () => {
            const a = await mkUser('a')
            for (const bad of ['https://fcm.googleapis.com@evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/?u=fcm.googleapis.com', 'https://fcm.googleapis.com:8443/x'])
                await expect(attempt(() => sub(a, bad))).rejects.toThrow(/bad_endpoint/)
            for (const ok of ['https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-par02p.notify.windows.com/w/?token=a'])
                await sub(a, ok)
        }))
    })

    describe('staff queue', () => {
        it('DB-NOTIF-50 staff_queue_counts: non-staff and anon refused; moderator gets 4 content queues; admin also payments / music_unavailable', () => inTx(async () => {
            const [u, m, ad] = [await mkUser('u'), await mkUser('m'), await mkUser('ad')]; await d.setRole(m, 'moderator'); await d.setRole(ad, 'admin')
            await expect(attempt(() => act(u, () => q('select public.staff_queue_counts()')))).rejects.toMatchObject({ code: '42501' })
            await expect(attempt(() => act(null, () => q('select public.staff_queue_counts()')))).rejects.toMatchObject({ code: '42501' })
            const get = (x: string) => act(x, async () => (await q('select public.staff_queue_counts() as r')).rows[0].r as Record<string, number>)
            expect(Object.keys(await get(m)).sort()).toEqual(['articles_review', 'music_pending', 'reports_open', 'support_new'])
            expect(Object.keys(await get(ad)).sort()).toEqual(['articles_review', 'music_pending', 'music_unavailable', 'payments_attention', 'reports_open', 'support_new'])
        }))
        it('DB-NOTIF-51 staff_push_collect: reports a queue only when it grew and the cooldown passed (5 min content / 15 min admin); a shrinking queue resets the base', () => inTx(async () => {
            const collect = async () => (await q('select public.staff_push_collect() as r')).rows[0].r as any[]
            await collect()
            const reset = (kind: string, count: number, pushedAgoMin: number | null) => q(
                `update public.staff_push_state set last_count = $2, last_pushed_at = case when $3::int is null then null else now() - make_interval(mins => $3::int) end where kind = $1`, [kind, count, pushedAgoMin])
            await reset('support_new', -1, null); await reset('payments_attention', -1, 10)
            const first = await collect()
            expect(first.find((x) => x.kind === 'support_new')).toMatchObject({ audience: 'moderator' })
            expect(first.find((x) => x.kind === 'payments_attention')).toBeUndefined()          // 10 min < 15 min admin cooldown
            expect((await collect()).find((x) => x.kind === 'support_new')).toBeUndefined()     // already told, nothing new
            await reset('support_new', -1, 1)
            expect((await collect()).find((x) => x.kind === 'support_new')).toBeUndefined()     // grew, but inside the 5 min cooldown
            await reset('support_new', 1000, null)
            expect((await collect()).find((x) => x.kind === 'support_new')).toBeUndefined()
            expect((await sql1(`select last_count from public.staff_push_state where kind = 'support_new'`)).last_count).toBeLessThan(1000)
        }))
    })

    describe('housekeeping', () => {
        it('DB-NOTIF-60 notif_purge: read > 30 days, unread > 90 days and seen > 60 days are removed; fresh rows stay', () => inTx(async () => {
            const a = await mkUser('a')
            const old = await ins(a, { read: new Date(Date.now() - 31 * 864e5).toISOString() })
            const oldUnread = await ins(a, { updated: new Date(Date.now() - 91 * 864e5).toISOString() })
            const keepRead = await ins(a, { read: new Date(Date.now() - 29 * 864e5).toISOString() })
            const keepUnread = await ins(a, { updated: new Date(Date.now() - 89 * 864e5).toISOString() })
            await q(`insert into public.notification_seen(recipient_id, group_key, actor_id, at) values ($1, 'g', $1, now() - interval '61 days'), ($1, 'g2', $1, now() - interval '59 days')`, [a])
            await act('service', () => q('select public.notif_purge()'))
            const left = (await q('select id from public.notifications where recipient_id = $1', [a])).rows.map((r) => r.id)
            expect(left.sort()).toEqual([keepRead, keepUnread].sort()); expect(left).not.toContain(old); expect(left).not.toContain(oldUnread)
            expect((await q('select group_key from public.notification_seen where recipient_id = $1', [a])).rows).toEqual([{ group_key: 'g2' }])
        }))
        it('DB-NOTIF-61 notification limits: type pattern, group <= 120, payload object <= 1 KB, at most 3 actors, count >= 1', () => inTx(async () => {
            const a = await mkUser('a')
            const bad = (sql: string, p: unknown[]) => expect(attempt(() => q(sql, p))).rejects.toMatchObject({ code: '23514' })
            await bad(`insert into public.notifications(recipient_id, type, group_key) values ($1, 'Bad1', 'g')`, [a])
            await bad(`insert into public.notifications(recipient_id, type, group_key) values ($1, 'like', $2)`, [a, 'g'.repeat(121)])
            await bad(`insert into public.notifications(recipient_id, type, group_key, payload) values ($1, 'like', 'g', '[]')`, [a])
            await bad(`insert into public.notifications(recipient_id, type, group_key, payload) values ($1, 'like', 'g', $2::jsonb)`, [a, JSON.stringify({ x: 'y'.repeat(1100) })])
            await bad(`insert into public.notifications(recipient_id, type, group_key, event_count) values ($1, 'like', 'g', 0)`, [a])
            await bad(`insert into public.notifications(recipient_id, type, group_key, actors) values ($1, 'like', 'g', array[$1::uuid, $1::uuid, $1::uuid, $1::uuid])`, [a])
        }))
        it('DB-NOTIF-62 notify.digest_stats feature exists: off for free, on for paid plans', async (ctx) => {
            const rows = (await q(`select p.key, pf.enabled from public.plan_features pf join public.plans p on p.id = pf.plan_id join public.features f on f.id = pf.feature_id where f.key = 'notify.digest_stats'`)).rows
            if (!rows.length) ctx.skip()
            expect(Object.fromEntries(rows.map((r) => [r.key, r.enabled]))).toMatchObject({ free: false, creator_plus: true })
        })
    })
})
