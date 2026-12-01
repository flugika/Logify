// apps/web/tests/db/reports.db.test.ts   P0/P1  (not yet run against a real DB)
// 20261113000003_report_article + 20261117000000_admin_reports + 20261123000000_report_hardening + 20261123000003_admin_reports_new_reporters
// + 20261124000001_report_abuse_guards: report_article rules, queue, admin actions, counts, notifications caused by moderation.
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding.
import { describe, it, expect } from 'vitest'
import { DB_URL, fnPrivs, useDb } from './_helpers'
import { makeAct } from './_act'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!DB_URL)('DB reports (DB-REP)', () => {
    const d = useDb()
    const { q, inTx, mkUser, mkArticle, attempt } = d
    const act = makeAct(q)
    const one = async (sql: string, p: unknown[] = []) => (await q(sql, p)).rows[0]
    const NIL = '00000000-0000-4000-8000-000000000000'

    const topicId = async () => ((await one(`select id from public.report_topics where is_active and 'article' = any(applies_to) order by id limit 1`))?.id ?? null) as number | null
    const run = (fn: (ctx: { skip: () => void }, topic: number) => Promise<void>) => (ctx: { skip: () => void }) => inTx(async () => {
        const t = await topicId(); if (t === null) ctx.skip()
        await fn(ctx, t as number)
    })
    const oldUser = async (tag: string) => { const u = await mkUser(tag); await q(`update public.users set created_at = now() - interval '10 days' where id = $1`, [u]); return u }
    const rep = async (reporter: string, art: string, topic: number, o: { status?: string; handled?: string | null; created?: string | null; reason?: string | null } = {}) =>
        (await one(
            `insert into public.reports(reporter_id, target_type, target_id, topic_id, reason, status, handled_at, created_at)
             values ($1, 'article', $2, $3, $4, coalesce($5, 'open')::public.report_status, $6::timestamptz, coalesce($7::timestamptz, now())) returning id`,
            [reporter, art, topic, o.reason ?? null, o.status ?? null, o.handled ?? null, o.created ?? null])).id as string
    // each reporter normally starts with a clean rate-limit slate so one test can make many calls; keep=true leaves the counters alone
    const report = async (u: string, art: string, topic: number, reason: string | null = null, keep = false) => {
        if (!keep) await q('delete from public.rate_limits where key = any($1)', [[`report:${u}`, `reportnew:${u}:d`]])
        return act(u, async () => (await one('select public.report_article($1::uuid, $2::smallint, $3) as r', [art, topic, reason])).r as string)
    }
    const art = (id: string) => one('select status, deleted_at, needs_review, review_reasons from public.articles where id = $1', [id])
    const queue = (mod: string, status = 'pending') => act(mod, async () => (await one('select public.admin_reports_queue($1) as r', [status])).r as any[])
    const logCount = async (action: string) => (await one('select count(*)::int as n from public.moderation_log where action = $1', [action])).n as number
    const notifTypes = async (uid: string) => (await q('select type, priority, payload from public.notifications where recipient_id = $1 order by created_at', [uid])).rows
    const mkMod = async (role: 'moderator' | 'admin' = 'moderator') => { const m = await mkUser('m'); await d.setRole(m, role); return m }
    const adm = (m: string, fn: string, ...a: unknown[]) => act(m, () => q(`select public.${fn}(${a.map((_, i) => `$${i + 1}`).join(', ')})`, a))

    describe('privileges', () => {
        it.each(['report_article', 'admin_reports_queue', 'admin_report_article_content', 'admin_resolve_article_reports', 'admin_restore_article', 'admin_delete_article', 'admin_reports_open_count'])(
            'DB-REP-01 %s: signed-in users only (staff check is inside)', async (n) => {
                const rows = await fnPrivs(d.client, n)
                expect(rows.length).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon, `${r.sig} anon`).toBe(false); expect(r.auth, `${r.sig} authenticated`).toBe(true) }
            })
        it.each(['_rl_over_day', '_staff_counts'])('DB-REP-01 %s is not an RPC', async (n) => {
            for (const r of await fnPrivs(d.client, n)) { expect(r.anon).toBe(false); expect(r.auth).toBe(false) }
        })
        // authenticated keeps table-level SELECT on purpose (policy `reports_read`, see DB-SEC-15): RLS is what must hide other people's rows.
        it('DB-REP-02 clients cannot write the reports table; anon cannot read it; authenticated only sees its own rows', run(async (_c, t) => {
            for (const role of ['anon', 'authenticated']) for (const p of ['INSERT', 'UPDATE', 'DELETE'])
                expect((await one('select has_table_privilege($1, $2, $3) as ok', [role, 'public.reports', p])).ok, `${role} ${p}`).toBe(false)
            expect((await one(`select has_table_privilege('anon', 'public.reports', 'SELECT') as ok`)).ok, 'anon SELECT').toBe(false)
            const [a, r, other] = [await mkUser('a'), await mkUser('r'), await mkUser('o')]
            await rep(r, await mkArticle(a), t)
            expect(await d.visibleRows(r, 'reports', `reporter_id = '${r}'`)).toBe(1)
            expect(await d.visibleRows(other, 'reports', `reporter_id = '${r}'`)).toBe(0)
            expect(await d.visibleRows(null, 'reports', `reporter_id = '${r}'`)).toBe(0)
        }))
    })

    describe('report_article', () => {
        it('DB-REP-10 results: ok, duplicate, own, not_found (draft / deleted / non-public / unknown), bad_topic, login (deleted account)', run(async (_c, t) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]
            const pub = await mkArticle(a)
            expect(await report(r, pub, t)).toBe('ok'); expect(await report(r, pub, t)).toBe('duplicate')
            expect(await report(a, pub, t)).toBe('own')
            for (const o of [{ status: 'draft' }, { deleted: true }, { visibility: 'followers' }])
                expect(await report(r, await mkArticle(a, o), t), JSON.stringify(o)).toBe('not_found')
            expect(await report(r, NIL, t)).toBe('not_found')
            expect(await report(r, await mkArticle(a), 32000)).toBe('bad_topic')
            const gone = await mkUser('g'); await q('update public.users set deleted_at = now() where id = $1', [gone])
            expect(await report(gone, await mkArticle(a), t)).toBe('login')
        }))
        it('DB-REP-11 reason is trimmed and cut at 200; blank -> null; the report is stored with the topic', run(async (_c, t) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]
            const [x, y] = [await mkArticle(a), await mkArticle(a)]
            await report(r, x, t, `  ${'z'.repeat(300)}  `); await report(r, y, t, '   ')
            const rows = (await q('select target_id, reason, topic_id, status from public.reports where reporter_id = $1', [r])).rows
            const rx = rows.find((v) => v.target_id === x)
            expect(rx).toMatchObject({ topic_id: t, status: 'open' })
            expect(rx?.reason).toHaveLength(200)
            expect(rows.find((v) => v.target_id === y)?.reason).toBeNull()
        }))
        it('DB-REP-12 rate limit 3 per minute per reporter: the 4th report (different authors) is rate_limited', run(async (_c, t) => {
            const r = await oldUser('r'); const authors = await Promise.all(['1', '2', '3', '4'].map((x) => mkUser(`a${x}`)))
            const out: string[] = []
            for (const a of authors) out.push(await report(r, await mkArticle(a), t, null, true))
            expect(out).toEqual(['ok', 'ok', 'ok', 'rate_limited'])
        }))
        it('DB-REP-13 accounts younger than 3 days also have a 3 per day cap; older accounts do not', run(async (_c, t) => {
            const [a, young, old] = [await mkUser('a'), await mkUser('y'), await oldUser('o')]
            for (const u of [young, old]) await q(`insert into public.rate_limits(key, window_start, hits) values ($1, date_trunc('day', now()), 3)`, [`reportnew:${u}:d`])
            expect(await report(young, await mkArticle(a), t, null, true)).toBe('rate_limited')
            expect(await report(old, await mkArticle(a), t, null, true)).toBe('ok')
        }))
        it('DB-REP-14 at most 3 articles of the same author per day per reporter; other authors and reports older than a day do not count', run(async (_c, t) => {
            const [x, y, r] = [await mkUser('x'), await mkUser('y'), await oldUser('r')]
            for (let i = 0; i < 3; i++) await rep(r, await mkArticle(x), t)
            expect(await report(r, await mkArticle(x), t)).toBe('rate_limited')
            expect(await report(r, await mkArticle(y), t)).toBe('ok')
            const r2 = await oldUser('r2')
            for (let i = 0; i < 3; i++) await rep(r2, await mkArticle(x), t, { created: new Date(Date.now() - 2 * 864e5).toISOString() })
            expect(await report(r2, await mkArticle(x), t)).toBe('ok')
        }))
        it('DB-REP-15 a report that was dismissed less than 30 days ago cannot be repeated; after 30 days or after a "resolved" it can', run(async (_c, t) => {
            const [a, r] = [await mkUser('a'), await oldUser('r')]
            const [recent, stale, resolved] = [await mkArticle(a), await mkArticle(a), await mkArticle(a)]
            // created long ago so these fixtures do not count toward the "3 per author per day" limit (REP-14)
            const old = new Date(Date.now() - 45 * 864e5).toISOString()
            await rep(r, recent, t, { status: 'dismissed', created: old, handled: new Date(Date.now() - 10 * 864e5).toISOString() })
            await rep(r, stale, t, { status: 'dismissed', created: old, handled: new Date(Date.now() - 31 * 864e5).toISOString() })
            await rep(r, resolved, t, { status: 'resolved', created: old, handled: new Date().toISOString() })
            expect([await report(r, recent, t), await report(r, stale, t), await report(r, resolved, t)]).toEqual(['duplicate', 'ok', 'ok'])
        }))
        it('DB-REP-16 auto-flag (needs_review + reason "reported") needs 3 distinct open reporters whose accounts are 3+ days old; young accounts never count; the reason is not duplicated', run(async (_c, t) => {
            const a = await mkUser('a'); const target = await mkArticle(a); const clean = await mkArticle(a)
            const olds = await Promise.all(['1', '2', '3', '4'].map((x) => oldUser(`o${x}`))); const youngs = await Promise.all(['1', '2', '3'].map((x) => mkUser(`y${x}`)))
            await report(olds[0], target, t); await report(olds[1], target, t)
            for (const y of youngs) await report(y, target, t)
            expect((await art(target)).needs_review).toBe(false)
            await report(olds[2], target, t)
            expect(await art(target)).toMatchObject({ needs_review: true, review_reasons: ['reported'] })
            await report(olds[3], target, t)
            expect((await art(target)).review_reasons).toEqual(['reported'])
            for (const y of youngs) await report(y, clean, t)
            expect((await art(clean)).needs_review).toBe(false)
        }))
    })

    describe('admin_reports_queue', () => {
        it('DB-REP-20 only moderators / admins; anon has no EXECUTE', run(async () => {
            const u = await mkUser('u'); const m = await mkMod()
            await expect(attempt(async () => queue(u))).rejects.toMatchObject({ code: '42501' })
            await expect(attempt(async () => act(null, () => q(`select public.admin_reports_queue('pending')`)))).rejects.toMatchObject({ code: '42501' })
            expect(Array.isArray(await queue(m))).toBe(true)
        }))
        it('DB-REP-21 one row per article: reporters, new_reporters (accounts < 3 days), topic counts, reasons, author counts; no reporter id or email anywhere in the payload', run(async (_c, t) => {
            const a = await mkUser('a'); const target = await mkArticle(a); const m = await mkMod()
            const [o1, o2, y1] = [await oldUser('o1'), await oldUser('o2'), await mkUser('y1')]
            await rep(o1, target, t, { reason: 'copied from my blog' }); await rep(o2, target, t); await rep(y1, target, t)
            const r = await queue(m); const it_ = r.find((x) => x.article_id === target)
            expect(it_).toMatchObject({ reporters: 3, new_reporters: 1, status: 'published', handled_at: null, outcome: null })
            expect(it_.topics).toEqual([expect.objectContaining({ id: t, n: 3 })])
            expect(it_.reasons).toEqual([expect.objectContaining({ topic_id: t, reason: 'copied from my blog' })])
            expect(it_.author).toMatchObject({ published_count: 1, hidden_count: 0 })
            const json = JSON.stringify(r)
            for (const id of [o1, o2, y1]) expect(json).not.toContain(id)
            expect(json).not.toMatch(/example\.test|reporter_id/)
        }))
        it('DB-REP-22 pending skips deleted articles and handled reports; done lists fully handled articles with the outcome; an article with a still-open report is not "done"', run(async (_c, t) => {
            const [a, r1, r2, m] = [await mkUser('a'), await mkUser('r1'), await mkUser('r2'), await mkMod()]
            const [open, gone, dis, res, mixed] = await Promise.all([1, 2, 3, 4, 5].map(() => mkArticle(a)))
            await rep(r1, open, t); await rep(r1, gone, t); await q('update public.articles set deleted_at = now() where id = $1', [gone])
            await rep(r1, dis, t, { status: 'dismissed', handled: new Date().toISOString() })
            await rep(r1, res, t, { status: 'resolved', handled: new Date().toISOString() })
            await rep(r1, mixed, t, { status: 'dismissed', handled: new Date().toISOString() }); await rep(r2, mixed, t)
            const ids = (list: any[]) => list.map((x) => x.article_id)
            const pending = await queue(m, 'pending'); const done = await queue(m, 'done')
            expect(ids(pending).filter((i) => [open, gone, dis, res, mixed].includes(i)).sort()).toEqual([open, mixed].sort())
            expect(ids(done).filter((i) => [open, gone, dis, res, mixed].includes(i)).sort()).toEqual([dis, res].sort())
            expect(done.find((x) => x.article_id === dis).outcome).toBe('dismissed'); expect(done.find((x) => x.article_id === res).outcome).toBe('resolved')
        }))
        it('DB-REP-23 order: flagged articles first, then reporters whose accounts are old, then more reporters', run(async (_c, t) => {
            const [a, m] = [await mkUser('a'), await mkMod()]
            const [X, Y, Z] = await Promise.all([1, 2, 3].map(() => mkArticle(a)))
            await rep(await mkUser('x1'), X, t); await rep(await mkUser('x2'), X, t)       // 2 young reporters
            await rep(await oldUser('y1'), Y, t)                                            // 1 old reporter
            await rep(await mkUser('z1'), Z, t); await q(`update public.articles set needs_review = true, review_reasons = array['url'] where id = $1`, [Z])
            const order = (await queue(m)).map((x) => x.article_id).filter((i) => [X, Y, Z].includes(i))
            expect(order).toEqual([Z, Y, X])
        }))
        it('DB-REP-24 the three counters agree: queue length, admin_reports_open_count and _staff_counts().reports_open (articles, not report rows; deleted excluded; "reviewing" counted)', run(async (_c, t) => {
            const [a, m, u] = [await mkUser('a'), await mkMod(), await mkUser('u')]
            const [x, y] = [await mkArticle(a), await mkArticle(a)]
            await rep(await mkUser('r1'), x, t); await rep(await mkUser('r2'), x, t); await rep(await mkUser('r3'), x, t)
            const rv = await rep(await mkUser('r4'), y, t); await q(`update public.reports set status = 'reviewing' where id = $1`, [rv])
            const staff = async () => (await one(`select (public._staff_counts() ->> 'reports_open')::int as n`)).n as number
            const openCount = () => act(m, async () => (await one('select public.admin_reports_open_count() as n')).n as number)
            const base = { staff: await staff(), open: await openCount(), q: (await queue(m)).length }
            expect(base.staff).toBe(base.open)
            if (base.open < 200) expect(base.q).toBe(base.open)
            await q('update public.articles set deleted_at = now() where id = $1', [x])
            expect(await staff()).toBe(base.staff - 1); expect(await openCount()).toBe(base.open - 1)
            expect(await act(u, async () => (await one('select public.admin_reports_open_count() as n')).n)).toBe(0)   // non-staff: 0, not an error
        }))
        it('DB-REP-25 any status other than "pending" behaves as "done" (no error)', run(async () => {
            const m = await mkMod()
            expect(Array.isArray(await queue(m, 'bogus'))).toBe(true)
        }))
    })

    describe('admin actions', () => {
        it('DB-REP-30 resolve: staff only; invalid action; unknown article; nothing to resolve', run(async (_c, t) => {
            const [a, u, m, r] = [await mkUser('a'), await mkUser('u'), await mkMod(), await mkUser('r')]
            const x = await mkArticle(a); await rep(r, x, t)
            await expect(attempt(async () => adm(u, 'admin_resolve_article_reports', x, 'hide', null))).rejects.toMatchObject({ code: '42501' })
            await expect(attempt(async () => adm(m, 'admin_resolve_article_reports', x, 'delete', null))).rejects.toThrow(/invalid_action/)
            await expect(attempt(async () => adm(m, 'admin_resolve_article_reports', NIL, 'hide', null))).rejects.toThrow(/article_not_found/)
            await expect(attempt(async () => adm(m, 'admin_resolve_article_reports', await mkArticle(a), 'dismiss', null))).rejects.toThrow(/nothing_to_resolve/)
            expect((await one(`select status from public.reports where target_id = $1`, [x])).status).toBe('open')
        }))
        it('DB-REP-31 dismiss: every open report closed by the moderator with a trimmed note, article untouched, only the "reported" flag removed, reporters told, author not told, action logged', run(async (_c, t) => {
            const [a, m, r1, r2] = [await mkUser('a'), await mkMod(), await mkUser('r1'), await mkUser('r2')]
            const [x, only] = [await mkArticle(a), await mkArticle(a)]
            await rep(r1, x, t); await rep(r2, x, t); await rep(r1, only, t)
            await q(`update public.articles set needs_review = true, review_reasons = array['reported', 'url'] where id = $1`, [x])
            await q(`update public.articles set needs_review = true, review_reasons = array['reported'] where id = $1`, [only])
            const before = await logCount('report.dismiss')
            await adm(m, 'admin_resolve_article_reports', x, 'dismiss', `  ${'n'.repeat(300)}  `); await adm(m, 'admin_resolve_article_reports', only, 'dismiss', null)
            const rows = (await q('select status, handled_by, handled_at, resolution from public.reports where target_id = $1', [x])).rows
            expect(rows).toHaveLength(2)
            for (const v of rows) expect(v).toMatchObject({ status: 'dismissed', handled_by: m, resolution: 'n'.repeat(200) }); expect(rows[0].handled_at).toBeTruthy()
            expect(await art(x)).toMatchObject({ status: 'published', needs_review: true, review_reasons: ['url'] })
            expect(await art(only)).toMatchObject({ needs_review: false, review_reasons: [] })
            expect(await logCount('report.dismiss') - before).toBe(2)
            expect((await notifTypes(r1)).map((n) => n.type)).toEqual(['report_resolved', 'report_resolved']); expect((await notifTypes(r2)).map((n) => n.type)).toEqual(['report_resolved'])
            expect((await notifTypes(r1))[0].payload).toEqual({})           // reporters learn "reviewed", not the verdict
            expect(await notifTypes(a)).toEqual([])
        }))
        it('DB-REP-32 hide: reports resolved, article hidden, author notified (high), logged; hiding twice is refused (nothing left to resolve)', run(async (_c, t) => {
            const [a, m, r] = [await mkUser('a'), await mkMod(), await mkUser('r')]
            const x = await mkArticle(a); await rep(r, x, t)
            const before = await logCount('article.hide')
            await adm(m, 'admin_resolve_article_reports', x, 'hide', 'spam')
            expect((await art(x)).status).toBe('hidden')
            expect((await one('select status, resolution from public.reports where target_id = $1', [x]))).toEqual({ status: 'resolved', resolution: 'spam' })
            expect(await notifTypes(a)).toMatchObject([{ type: 'article_hidden', priority: 'high' }])
            expect(await logCount('article.hide') - before).toBe(1)
            await expect(attempt(async () => adm(m, 'admin_resolve_article_reports', x, 'hide', null))).rejects.toThrow(/nothing_to_resolve/)
        }))
        it('DB-REP-33 restore: staff only; only hidden, not-deleted articles; back to published; logged; the author is not notified again', run(async (_c, t) => {
            const [a, m, u, r] = [await mkUser('a'), await mkMod(), await mkUser('u'), await mkUser('r')]
            const x = await mkArticle(a); await rep(r, x, t)
            await expect(attempt(async () => adm(m, 'admin_restore_article', x, null))).rejects.toThrow(/not_hidden/)
            await adm(m, 'admin_resolve_article_reports', x, 'hide', null)
            await expect(attempt(async () => adm(u, 'admin_restore_article', x, null))).rejects.toMatchObject({ code: '42501' })
            const before = await logCount('article.restore')
            await adm(m, 'admin_restore_article', x, 'ok after edit')
            expect((await art(x)).status).toBe('published'); expect(await logCount('article.restore') - before).toBe(1)
            expect((await notifTypes(a)).filter((n) => n.type === 'article_hidden')).toHaveLength(1)
            const del = await mkArticle(a); await q(`update public.articles set status = 'hidden', deleted_at = now() where id = $1`, [del])   // insert would turn 'hidden' into 'draft'
            await expect(attempt(async () => adm(m, 'admin_restore_article', del, null))).rejects.toThrow(/not_hidden/)
        }))
        it('DB-REP-34 delete: admins only (a moderator gets 42501); soft delete, flag cleared, open reports resolved ("deleted" or the note), logged; second delete -> article_not_found; leaves the queue and the counters', run(async (_c, t) => {
            const [a, m, ad, r] = [await mkUser('a'), await mkMod(), await mkMod('admin'), await mkUser('r')]
            const [x, y] = [await mkArticle(a), await mkArticle(a)]; await rep(r, x, t); await rep(await mkUser('r2'), y, t)
            await expect(attempt(async () => adm(m, 'admin_delete_article', x, null))).rejects.toMatchObject({ code: '42501' })
            const before = await logCount('article.delete')
            await adm(ad, 'admin_delete_article', x, null); await adm(ad, 'admin_delete_article', y, '  dup  ')
            expect(await art(x)).toMatchObject({ needs_review: false }); expect((await art(x)).deleted_at).toBeTruthy()
            expect((await one(`select status, resolution, handled_by from public.reports where target_id = $1`, [x]))).toEqual({ status: 'resolved', resolution: 'deleted', handled_by: ad })
            expect((await one(`select resolution from public.reports where target_id = $1`, [y])).resolution).toBe('dup')
            expect(await logCount('article.delete') - before).toBe(2)
            await expect(attempt(async () => adm(ad, 'admin_delete_article', x, null))).rejects.toThrow(/article_not_found/)
            expect((await queue(m)).map((i) => i.article_id)).not.toContain(x)
            expect((await notifTypes(r)).map((n) => n.type)).toEqual(['report_resolved'])
        }))
        it('DB-REP-35 content: staff only, only for articles that have been reported (no way to read arbitrary drafts), returns the content json', run(async (_c, t) => {
            const [a, m, u, r] = [await mkUser('a'), await mkMod(), await mkUser('u'), await mkUser('r')]
            const [reported, secret] = [await mkArticle(a), await mkArticle(a, { status: 'draft' })]
            await q(`update public.articles set content = '{"type":"doc","content":[]}'::jsonb where id = $1`, [reported]); await rep(r, reported, t)
            await expect(attempt(async () => adm(u, 'admin_report_article_content', reported))).rejects.toMatchObject({ code: '42501' })
            await expect(attempt(async () => adm(m, 'admin_report_article_content', secret))).rejects.toThrow(/not_reported/)
            await expect(attempt(async () => adm(m, 'admin_report_article_content', NIL))).rejects.toThrow(/not_reported/)
            const res = await adm(m, 'admin_report_article_content', reported)
            expect(res.rows[0].admin_report_article_content).toEqual({ content: { type: 'doc', content: [] } })
        }))
    })
})
