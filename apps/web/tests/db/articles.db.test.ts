// apps/web/tests/db/articles.db.test.ts   P0/P1
// 20261111000000_articles_guard_publish_checks.sql (articles_guard) + 20261113000001_purge_deleted_articles.sql (purgeable_articles / hard_delete_articles).
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding (docs/test-findings.md).
import { describe, it, expect } from 'vitest'
import { DB_URL, fnPrivs, useDb, code, type Row } from './_helpers'


describe.skipIf(!DB_URL)('DB articles: publish guard + purge (DB-ART)', () => {
    const d = useDb()
    const { q, as, inTx, mkUser, mkArticle, attempt } = d
    const one = async (sql: string, p: unknown[] = []): Promise<Row> => (await q(sql, p)).rows[0]
    const slug = () => `dbt-${Math.random().toString(36).slice(2, 10)}`
    const own = () => new Date().toISOString()
    const ins = (a: string, o: { status?: string; own?: boolean; text?: string } = {}) => q(
        `insert into public.articles(author_id, slug, title, plain_text, status, ownership_confirmed_at)
         values ($1, $2, 'dbt title', $3, $4::public.content_status, $5) returning id, status, published_at`,
        [a, slug(), o.text ?? 'hello', o.status ?? 'published', o.own === false ? null : own()])
    const status = async (id: string) => (await one('select status from public.articles where id = $1', [id])).status as string

    describe('articles_guard (trigger)', () => {
        it('DB-ART-01 an author cannot INSERT a published article without ownership_confirmed_at (ownership_required); a draft needs neither; a complete one is published with published_at', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(attempt(() => as(a, () => ins(a, { own: false })))).rejects.toThrow(/ownership_required/)
            expect((await as(a, () => ins(a, { status: 'draft', own: false, text: '' }))).rows[0].status).toBe('draft')
            const ok = (await as(a, () => ins(a))).rows[0]
            expect(ok.status).toBe('published'); expect(ok.published_at).toBeTruthy()
        }))
        // F-B8-04 (confirmed on first run): the UPDATE path rejects empty text (DB-ART-02) but an INSERT as published with empty text is accepted.
        it('DB-ART-01b an author cannot INSERT a published article with empty text (empty_content), same as on UPDATE', () => inTx(async () => {
            const a = await mkUser('a')
            for (const t of ['', '   \n ']) await expect(attempt(() => as(a, () => ins(a, { text: t })))).rejects.toThrow(/empty_content/)
        }))
        it('DB-ART-02 the same check applies when a draft becomes published (UPDATE); fixing the draft first makes it pass and sets published_at', () => inTx(async () => {
            const a = await mkUser('a')
            const id = await mkArticle(a, { status: 'draft' }); await q('update public.articles set ownership_confirmed_at = null where id = $1', [id])
            await expect(attempt(() => as(a, () => q(`update public.articles set status = 'published' where id = $1`, [id])))).rejects.toThrow(/ownership_required/)
            await q(`update public.articles set ownership_confirmed_at = now(), plain_text = '' where id = $1`, [id])
            await expect(attempt(() => as(a, () => q(`update public.articles set status = 'published' where id = $1`, [id])))).rejects.toThrow(/empty_content/)
            await q(`update public.articles set plain_text = 'now with text' where id = $1`, [id])
            expect((await as(a, () => q(`update public.articles set status = 'published' where id = $1 returning published_at`, [id]))).rows[0].published_at).toBeTruthy()
        }))
        it('DB-ART-03 the errors are NOT 23514 (saveArticle maps 23514 to "content too long")', () => inTx(async () => {
            const a = await mkUser('a')
            const e = await attempt(() => as(a, () => ins(a, { own: false }))).catch((x: unknown) => x)
            expect(code(e)).not.toBe('23514'); expect((e as Error).message).toMatch(/ownership_required/)
        }))
        it('DB-ART-04 only the moment of publishing is checked: editing an already published article is not re-validated for its author', () => inTx(async () => {
            const a = await mkUser('a'); const id = await mkArticle(a)
            expect((await as(a, () => q(`update public.articles set title = 'edited' where id = $1`, [id]))).rowCount).toBe(1)
        }))
        it('DB-ART-05 the guard is backed by a table CHECK (articles_publish_needs_ownership): even postgres cannot store a published article without ownership', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(attempt(() => ins(a, { own: false }))).rejects.toMatchObject({ code: '23514', constraint: 'articles_publish_needs_ownership' })
        }))
        it('DB-ART-06 INSERT with status hidden / removed is coerced to draft', () => inTx(async () => {
            const a = await mkUser('a')
            for (const s of ['hidden', 'removed']) expect(await status(await mkArticle(a, { status: s }))).toBe('draft')
        }))
        it('DB-ART-07 an author cannot hide/remove his own article (42501, status unchanged) and cannot lift a hidden one', () => inTx(async () => {
            const a = await mkUser('a'); const id = await mkArticle(a)
            for (const s of ['hidden', 'removed'])
                await expect(attempt(() => as(a, () => q(`update public.articles set status = $2::public.content_status where id = $1`, [id, s])))).rejects.toMatchObject({ code: '42501' })
            expect(await status(id)).toBe('published')
            await q(`update public.articles set status = 'hidden' where id = $1`, [id])           // staff/system action (auth.uid() is null)
            const res = await attempt(() => as(a, () => q(`update public.articles set status = 'published' where id = $1`, [id]))).then((r) => ({ rows: r.rowCount }), (e) => ({ code: code(e) }))
            expect(res).not.toEqual({ rows: 1 })       // either 42501 (trigger) or 0 rows (RLS hides it); both keep it hidden
            expect(await status(id)).toBe('hidden')
        }))
        it('DB-ART-08 updated_at is forced to now() on UPDATE; published_at is set once and then kept', () => inTx(async () => {
            const a = await mkUser('a'); const id = await mkArticle(a)
            const r = await one(`update public.articles set title = 'x2', updated_at = '2000-01-01' where id = $1 returning updated_at = now() as forced, published_at`, [id])
            expect(r.forced).toBe(true); expect(r.published_at).toBeTruthy()
            await q(`update public.articles set published_at = '2020-05-05T00:00:00Z' where id = $1`, [id])
            await q(`update public.articles set title = 'x3' where id = $1`, [id])
            expect((await one(`select published_at = '2020-05-05T00:00:00Z'::timestamptz as same from public.articles where id = $1`, [id])).same).toBe(true)
        }))
        it('DB-ART-09 articles_guard is not an RPC', async () => {
            const rows = await fnPrivs(d.client, 'articles_guard'); expect(rows.length).toBeGreaterThan(0)
            for (const r of rows) { expect(r.anon).toBe(false); expect(r.auth).toBe(false) }
        })
    })

    describe('purge: purgeable_articles / hard_delete_articles', () => {
        const purgeable = async (days = 30, limit = 100) => (await q('select article_id, paths from public.purgeable_articles($1::int, $2::int)', [days, limit])).rows as { article_id: string; paths: string[] }[]
        const deletedAt = (id: string, sql: string) => q(`update public.articles set deleted_at = ${sql} where id = $1`, [id])
        const hardDelete = async (ids: string[]) => (await one('select public.hard_delete_articles($1::uuid[]) as n', [ids])).n as number

        it('DB-ART-20 both functions are service_role only', async () => {
            for (const f of ['purgeable_articles', 'hard_delete_articles']) {
                const rows = await fnPrivs(d.client, f); expect(rows.length, f).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon, `${r.sig} anon`).toBe(false); expect(r.auth, `${r.sig} authenticated`).toBe(false); expect(r.svc, `${r.sig} service_role`).toBe(true) }
            }
        })
        it('DB-ART-21 purgeable = soft-deleted AND older than p_days; live and recently deleted articles are not listed; oldest first; p_limit applies', () => inTx(async () => {
            const a = await mkUser('a')
            const [old1, old2, recent, live] = [await mkArticle(a), await mkArticle(a), await mkArticle(a), await mkArticle(a)]
            await deletedAt(old1, `'1970-01-02'`); await deletedAt(old2, `'1970-01-03'`); await deletedAt(recent, `now() - interval '5 days'`)
            const ids = (await purgeable(30, 1000)).map((r) => r.article_id)
            expect(ids).toEqual(expect.arrayContaining([old1, old2])); expect(ids).not.toContain(recent); expect(ids).not.toContain(live)
            expect(ids.indexOf(old1)).toBeLessThan(ids.indexOf(old2))   // F-B8-06 (fixed in 20261129000000): deterministic order
            expect((await purgeable(30, 1)).map((r) => r.article_id)).toEqual([old1])
            expect((await purgeable(30, 2)).map((r) => r.article_id)).toEqual([old1, old2])
            expect((await purgeable(3, 1000)).map((r) => r.article_id)).toContain(recent)
        }))
        it('DB-ART-22 paths: only the author\'s own covers are returned; a cover that another LIVE article still uses is kept; one used only by another deleted article is returned', (ctx) => inTx(async () => {
            const base = await d.baseFromFn('articles_validate_media', 'article-covers')
            if (!base || !base.includes('/storage/v1/object/public/article-covers/')) ctx.skip()
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            const cover = (uid: string, f: string) => `${base}${uid}/${f}`
            const mk = async (uid: string, f: string | null, deleted: boolean) => {
                const id = await mkArticle(uid); if (f) await q('update public.articles set cover_path = $2 where id = $1', [id, cover(uid, f)])
                if (deleted) await deletedAt(id, `'1970-01-02'`); return id
            }
            const [mine, shared, sharedLive, onlyDeletedTwin1, onlyDeletedTwin2] = [
                await mk(a, 'mine.webp', true), await mk(a, 'shared.webp', true), await mk(a, null, false), await mk(a, 'twin.webp', true), await mk(a, null, true)]
            await q('update public.articles set cover_path = $2 where id = $1', [sharedLive, cover(a, 'shared.webp')])
            await q('update public.articles set cover_path = $2 where id = $1', [onlyDeletedTwin2, cover(a, 'twin.webp')])
            // b has his own deleted article: its own path is returned, and nothing leaks between authors
            const foreign = await mk(b, 'b.webp', true)
            const res = Object.fromEntries((await purgeable(30, 10000)).map((r) => [r.article_id, r.paths]))
            expect(res[mine]).toEqual([`${a}/mine.webp`])
            expect(res[shared]).toEqual([])
            expect(res[onlyDeletedTwin1]).toEqual([`${a}/twin.webp`]); expect(res[onlyDeletedTwin2]).toEqual([`${a}/twin.webp`])
            expect(res[foreign]).toEqual([`${b}/b.webp`])
        }))
        it('DB-ART-23 inline figure src (nested too) is collected; one a LIVE article still uses is kept', (ctx) => inTx(async () => {
            const base = await d.baseFromFn('articles_validate_media', 'article-covers')
            if (!base || !base.includes('/storage/v1/object/public/article-covers/')) ctx.skip()
            const a = await mkUser('a')
            const fig = (f: string) => ({ type: 'figure', attrs: { src: `${base}${a}/inline/${f}` } })
            const setContent = (id: string, content: unknown[]) =>
                q('update public.articles set content = $2::jsonb where id = $1', [id, JSON.stringify({ type: 'doc', content })])
            const [gone, live] = [await mkArticle(a), await mkArticle(a)]
            await setContent(gone, [fig('solo.png'), { type: 'blockquote', content: [fig('nested.webp')] }, fig('shared.jpg')])
            await setContent(live, [fig('shared.jpg')])
            await deletedAt(gone, `'1970-01-02'`)
            const paths = (await purgeable(30, 10000)).find((r) => r.article_id === gone)?.paths ?? []
            expect([...paths].sort()).toEqual([`${a}/inline/nested.webp`, `${a}/inline/solo.png`])
        }))
        it('DB-ART-24 hard_delete_articles removes only SOFT-DELETED ids (a live id is ignored), returns the row count, and clears likes / saves of the removed ones', () => inTx(async () => {
            const [a, l] = [await mkUser('a'), await mkUser('l')]
            const [gone, live] = [await mkArticle(a), await mkArticle(a)]
            for (const x of [gone, live]) { await q('insert into public.likes(user_id, article_id) values ($1, $2)', [l, x]); await q('insert into public.saves(user_id, article_id) values ($1, $2)', [l, x]) }
            await deletedAt(gone, `'1970-01-02'`)
            expect(await hardDelete([gone, live])).toBe(1)
            expect((await q('select 1 from public.articles where id = $1', [gone])).rowCount).toBe(0)
            expect((await q('select 1 from public.articles where id = $1', [live])).rowCount).toBe(1)
            for (const t of ['likes', 'saves']) {
                expect((await q(`select 1 from public.${t} where article_id = $1`, [gone])).rowCount, `${t} of the removed article`).toBe(0)
                expect((await q(`select 1 from public.${t} where article_id = $1`, [live])).rowCount, `${t} of the live article`).toBe(1)
            }
        }))
        it('DB-ART-25 hard_delete_articles: empty or unknown ids -> 0', () => inTx(async () => {
            expect(await hardDelete([])).toBe(0)
            expect(await hardDelete(['00000000-0000-4000-8000-000000000000'])).toBe(0)
        }))
        it('DB-ART-26 purge_old_data leaves a 45-day article for the storage cron; removes it only after 60 days', () => inTx(async () => {
            const a = await mkUser('a')
            const [waiting, stale] = [await mkArticle(a), await mkArticle(a)]
            await deletedAt(waiting, `now() - interval '45 days'`); await deletedAt(stale, `now() - interval '61 days'`)
            await q('select public.purge_old_data()')
            expect((await q('select 1 from public.articles where id = $1', [waiting])).rowCount).toBe(1)
            expect((await q('select 1 from public.articles where id = $1', [stale])).rowCount).toBe(0)
        }))
    })
})
