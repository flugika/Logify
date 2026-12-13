// apps/web/tests/db/staff-counts.db.test.ts   P1
// _staff_counts / staff_queue_counts / staff_push_collect: ตัวเลขคิวทีมงานต้องตรงกับต้นทาง และไม่หลุดสิทธิ์
// เพิ่มหลังเจอ regression: 20261206000000_error_monitoring ทับ reports_open ของ 20261124000001 ด้วยนิยามเก่า
// (migration หลัง ๆ ที่ create or replace ฟังก์ชันเดิมจากไฟล์เก่า จะถูกเทสต์ชุดนี้จับได้)
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'
import { makeAct } from './_act'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!DB_URL)('DB staff counts (DB-STAFF)', () => {
    const d = useDb()
    const { q, inTx, mkUser, mkArticle } = d
    const act = makeAct(q)

    const counts = async () => (await q('select public._staff_counts() as r')).rows[0].r as Record<string, number>
    const grp = (status: string) => q(
        `insert into public.error_groups(fingerprint, kind, message, status) values (md5(gen_random_uuid()::text), 'server', 'dbt', $1)`, [status])
    const queueAs = (uid: string) => act(uid, async () => (await q('select public.staff_queue_counts() as r')).rows[0].r as Record<string, number>)
    const collect = async () => (await q('select public.staff_push_collect() as r')).rows[0].r as any[]
    const topicId = async () => ((await q(`select id from public.report_topics where is_active and 'article' = any(applies_to) order by id limit 1`)).rows[0]?.id ?? null) as number | null
    const rep = (reporter: string, art: string, topic: number, status = 'open') => q(
        `insert into public.reports(reporter_id, target_type, target_id, topic_id, status) values ($1, 'article', $2, $3, $4::public.report_status)`, [reporter, art, topic, status])

    it('DB-STAFF-01 errors_new counts only groups with status "new" (ack / resolved / ignored are not counted)', () => inTx(async () => {
        const before = (await counts()).errors_new
        await grp('new'); await grp('new'); await grp('ack'); await grp('resolved'); await grp('ignored')
        expect((await counts()).errors_new - before).toBe(2)
        await q(`update public.error_groups set status = 'ack' where status = 'new' and message = 'dbt'`)
        expect((await counts()).errors_new).toBe(before)
    }))

    it('DB-STAFF-02 errors_new / payments_attention / music_unavailable are admin only; moderator gets exactly 4 content queues', () => inTx(async () => {
        const [m, ad] = [await mkUser('m'), await mkUser('ad')]; await d.setRole(m, 'moderator'); await d.setRole(ad, 'admin')
        await grp('new')
        expect(Object.keys(await queueAs(m)).sort()).toEqual(['articles_review', 'music_pending', 'reports_open', 'support_new'])
        const adminKeys = Object.keys(await queueAs(ad)).sort()
        expect(adminKeys).toEqual(['articles_review', 'errors_new', 'music_pending', 'music_unavailable', 'payments_attention', 'reports_open', 'support_new'])
        expect((await queueAs(ad)).errors_new).toBeGreaterThanOrEqual(1)
    }))

    it('DB-STAFF-03 staff_push_collect: errors_new is reported with audience "admin"; content queues with "moderator"', () => inTx(async () => {
        await collect()
        await q(`update public.staff_push_state set last_count = -1, last_pushed_at = null where kind in ('errors_new', 'support_new')`)
        await grp('new')
        const out = await collect()
        expect(out.find((x) => x.kind === 'errors_new')).toMatchObject({ audience: 'admin' })
        expect(out.find((x) => x.kind === 'errors_new').new).toBeGreaterThanOrEqual(1)
        expect(out.find((x) => x.kind === 'support_new')).toMatchObject({ audience: 'moderator' })
    }))

    it('DB-STAFF-04 drift guard: every key of _staff_counts() is tracked by staff_push_collect (no queue silently without push)', () => inTx(async () => {
        await q('delete from public.staff_push_state')
        await collect()
        const kinds = (await q('select kind from public.staff_push_state')).rows.map((r) => r.kind).sort()
        expect(kinds).toEqual(Object.keys(await counts()).sort())
    }))

    it('DB-STAFF-05 reports_open counts articles, not report rows; "reviewing" counted; deleted articles and handled reports excluded', async (ctx) => inTx(async () => {
        const t = await topicId(); if (t === null) ctx.skip()
        const a = await mkUser('a'); const base = (await counts()).reports_open
        const [x, y, z, w] = await Promise.all([1, 2, 3, 4].map(() => mkArticle(a)))
        for (const tag of ['1', '2', '3']) await rep(await mkUser(`r${tag}`), x, t as number)      // 3 rows, 1 article
        await rep(await mkUser('r4'), y, t as number, 'reviewing')
        await rep(await mkUser('r5'), z, t as number, 'dismissed')                                  // handled: not counted
        await rep(await mkUser('r6'), w, t as number); await q('update public.articles set deleted_at = now() where id = $1', [w])  // deleted: not counted
        expect((await counts()).reports_open - base).toBe(2)
        await q('update public.articles set deleted_at = now() where id = $1', [x])
        expect((await counts()).reports_open - base).toBe(1)
    }))

    it('DB-STAFF-06 reports_open (_staff_counts) always equals admin_reports_open_count() for a moderator', async (ctx) => inTx(async () => {
        const t = await topicId(); if (t === null) ctx.skip()
        const [a, m] = [await mkUser('a'), await mkUser('m')]; await d.setRole(m, 'moderator')
        const art = await mkArticle(a); await rep(await mkUser('r1'), art, t as number)
        const open = await act(m, async () => (await q('select public.admin_reports_open_count() as n')).rows[0].n as number)
        expect((await counts()).reports_open).toBe(open)
    }))
})
