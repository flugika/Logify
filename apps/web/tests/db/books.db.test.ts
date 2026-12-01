// apps/web/tests/db/books.db.test.ts   P1  (not yet run against a real DB)
// 20261118000000_books.sql: buy_links validation + domain allow-list, domain requests, 3-book limit, set_article_books, book-covers bucket.
// The books table definition (init_schema) was not available when this was written: mkBook() fills required columns from
// information_schema. If it cannot, pass the column in `overrides`.
// Plain failing tests (no it.fails) = unknown whether the DB is wrong; if red, that IS the finding.
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'
import { makeAct } from './_act'

describe.skipIf(!DB_URL)('DB books (DB-BOOK)', () => {
    const d = useDb()
    const { q, as, inTx, mkUser, mkArticle } = d
    const act = makeAct(q)   // as() rolls back its side effects; act() keeps them so we can inspect the result

    async function mkBook(owner: string, overrides: Record<string, unknown> = {}): Promise<string> {
        const { rows: cols } = await q(
            `select column_name as n, data_type as t, udt_name as u from information_schema.columns
              where table_schema = 'public' and table_name = 'books' and is_nullable = 'NO'
                and column_default is null and is_generated = 'NEVER' and coalesce(is_identity, 'NO') = 'NO'`)
        const vals: Record<string, unknown> = { owner_id: owner, ...overrides }
        for (const c of cols) {
            if (c.n in vals) continue
            if (c.t === 'uuid') vals[c.n] = owner
            else if (['text', 'character varying', 'citext'].includes(c.t) || c.u === 'citext') vals[c.n] = 'dbt book'
            else if (['integer', 'smallint', 'bigint', 'numeric'].includes(c.t)) vals[c.n] = 1
            else if (c.t === 'boolean') vals[c.n] = false
            else if (c.t === 'jsonb' || c.t === 'json') vals[c.n] = []
            else if (c.t === 'USER-DEFINED') {
                vals[c.n] = (await q(`select e.enumlabel as l from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = $1 order by e.enumsortorder limit 1`, [c.u])).rows[0]?.l
            } else throw new Error(`mkBook: cannot fill books.${c.n} (${c.t}); pass it in overrides`)
        }
        const names = Object.keys(vals)
        const params = names.map((n) => (vals[n] !== null && typeof vals[n] === 'object' ? JSON.stringify(vals[n]) : vals[n]))
        const { rows } = await q(
            `insert into public.books(${names.map((n) => `"${n}"`).join(',')}) values (${names.map((_, i) => `$${i + 1}`).join(',')}) returning id`, params)
        return rows[0].id as string
    }
    const setLinks = (id: string, v: unknown) => q('update public.books set buy_links = $2::jsonb where id = $1', [id, JSON.stringify(v)])
    const L = (url: string, extra: Record<string, unknown> = {}) => ({ label: 'Shop', url, ...extra })

    describe('buy_links validation (books_validate)', () => {
        const GOOD: [string, unknown][] = [
            ['empty list', []],
            ['allowed domain', [L('https://meb.co.th/book/1')]],
            ['subdomain of an allowed domain', [L('https://www.meb.co.th/x?a=1#f')]],
            ['explicit port', [L('https://shopee.co.th:443/p')]],
            ['upper-case scheme and host', [L('HTTPS://MEB.CO.TH/A')]],
            ['price 0 / 100000 / null', [L('https://meb.co.th', { price: 0 }), L('https://meb.co.th', { price: 100000 }), L('https://meb.co.th', { price: null })]],
            ['5 links', Array.from({ length: 5 }, () => L('https://meb.co.th'))],
            ['500-char url', [L(`https://meb.co.th/${'a'.repeat(500 - 'https://meb.co.th/'.length)}`)]],
        ]
        it.each(GOOD)('DB-BOOK-01 accepted: %s', async (_n, links) => inTx(async () => {
            const o = await mkUser('o'); const b = await mkBook(o)
            expect((await setLinks(b, links)).rowCount).toBe(1)
        }))

        const BAD: [string, unknown, RegExp][] = [
            ['http (not https)', [L('http://meb.co.th/x')], /invalid_link/],
            ['no scheme', [L('meb.co.th/x')], /invalid_link/],
            ['javascript:', [L('javascript:alert(1)')], /invalid_link/],
            ['userinfo trick', [L('https://meb.co.th@evil.com/x')], /invalid_link/],
            ['backslash trick', [L('https://meb.co.th\\@evil.com')], /invalid_link/],
            ['space in url', [L('https://meb.co.th/a b')], /invalid_link/],
            ['url over 500 chars', [L(`https://meb.co.th/${'a'.repeat(500)}`)], /invalid_link/],
            ['empty label', [{ label: '', url: 'https://meb.co.th' }], /invalid_link/],
            ['31-char label', [{ label: 'x'.repeat(31), url: 'https://meb.co.th' }], /invalid_link/],
            ['price above 100000', [L('https://meb.co.th', { price: 100001 })], /invalid_link/],
            ['negative price', [L('https://meb.co.th', { price: -1 })], /invalid_link/],
            ['string price', [L('https://meb.co.th', { price: '10' })], /invalid_link/],
            ['6 links', Array.from({ length: 6 }, () => L('https://meb.co.th')), /invalid_link/],
            ['object instead of array', L('https://meb.co.th'), /invalid_link/],
            ['string item', ['https://meb.co.th'], /invalid_link/],
            ['null item', [null], /invalid_link/],
            ['domain not in the list', [L('https://evil.example/x')], /link_domain_not_allowed/],
            ['prefix look-alike', [L('https://evilmeb.co.th/x')], /link_domain_not_allowed/],
            ['allowed name as a sub-label of another host', [L('https://meb.co.th.evil.com/')], /link_domain_not_allowed/],
            ['trailing dot', [L('https://meb.co.th./x')], /link_domain_not_allowed/],
            ['one bad link among good ones', [L('https://meb.co.th'), L('https://evil.example')], /link_domain_not_allowed/],
        ]
        it.each(BAD)('DB-BOOK-02 rejected (23514): %s', async (_n, links, re) => inTx(async () => {
            const o = await mkUser('o'); const b = await mkBook(o)
            await expect(setLinks(b, links)).rejects.toMatchObject({ code: '23514', message: expect.stringMatching(re) })
        }))
        it('DB-BOOK-02b the same check runs on INSERT', () => inTx(async () => {
            const o = await mkUser('o')
            await expect(mkBook(o, { buy_links: [L('https://evil.example')] })).rejects.toMatchObject({ code: '23514' })
        }))
        it('DB-BOOK-02c price_thb: 0 and 100000 accepted; negative / above 100000 -> 23514', () => inTx(async () => {
            const o = await mkUser('o'); const b = await mkBook(o)
            for (const ok of [0, 100000]) expect((await q('update public.books set price_thb = $2 where id = $1', [b, ok])).rowCount).toBe(1)
            for (const bad of [-0.01, 100000.01])
                await expect(d.attempt(() => q('update public.books set price_thb = $2 where id = $1', [b, bad]))).rejects.toMatchObject({ code: '23514' })
        }))
    })

    describe('allow-list table (book_link_domains)', () => {
        it('DB-BOOK-03 deactivating a domain rejects NEW links to it; existing links stay and other edits still work', () => inTx(async () => {
            const o = await mkUser('o'); const b = await mkBook(o, { buy_links: [L('https://meb.co.th/x')] })
            await q(`update public.book_link_domains set is_active = false where domain = 'meb.co.th'`)
            expect((await q(`update public.books set price_thb = 10 where id = $1`, [b])).rowCount).toBe(1)   // trigger is `update of buy_links` only
            await expect(setLinks(b, [L('https://meb.co.th/x')])).rejects.toThrow(/link_domain_not_allowed/)
        }))
        it('DB-BOOK-04 clients: anon/authenticated read active rows only and cannot write', () => inTx(async () => {
            const u = await mkUser('u')
            expect(await d.visibleRows(null, 'book_link_domains', `domain = 'meb.co.th'`)).toBe(1)
            await q(`update public.book_link_domains set is_active = false where domain = 'meb.co.th'`)
            expect(await d.visibleRows(null, 'book_link_domains', `domain = 'meb.co.th'`)).toBe(0)
            expect(await d.visibleRows(u, 'book_link_domains', `domain = 'meb.co.th'`)).toBe(0)
            await expect(as(u, () => q(`insert into public.book_link_domains(domain, label) values ('x.example', 'X')`))).rejects.toMatchObject({ code: '42501' })
            await expect(as(u, () => q(`update public.book_link_domains set is_active = true`))).rejects.toMatchObject({ code: '42501' })
        }))
    })

    describe('domain requests (book_domain_requests)', () => {
        const request = (uid: string, domain: string) => as(uid, () => q(`insert into public.book_domain_requests(domain, url, note) values ($1, 'https://x.example', 'n')`, [domain]))
        it('DB-BOOK-05 own request accepted; on behalf of someone else -> RLS 42501; bad domain format -> 23514', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            expect((await request(a, 'shop-a.example')).rowCount).toBe(1)
            await expect(d.attempt(() => as(a, () => q(`insert into public.book_domain_requests(requested_by, domain) values ($1, 'shop-b.example')`, [b])))).rejects.toMatchObject({ code: '42501' })
            await expect(d.attempt(() => request(a, 'Not A Domain'))).rejects.toMatchObject({ code: '23514' })
        }))
        it('DB-BOOK-06 one pending request per (user, domain); allowed again once it is no longer pending', () => inTx(async () => {
            const a = await mkUser('a')
            await q(`insert into public.book_domain_requests(requested_by, domain) values ($1, 'dup.example')`, [a])
            // as() rolls back after each call, so the second insert runs in the same callback as the first
            await as(a, async () => {
                await q(`insert into public.book_domain_requests(domain) values ('dup2.example')`)
                await expect(d.attempt(() => q(`insert into public.book_domain_requests(domain) values ('dup2.example')`))).rejects.toMatchObject({ code: '23505' })
            })
            await expect(d.attempt(() => q(`insert into public.book_domain_requests(requested_by, domain) values ($1, 'dup.example')`, [a]))).rejects.toMatchObject({ code: '23505' })
            await q(`update public.book_domain_requests set status = 'rejected' where requested_by = $1`, [a])
            expect((await q(`insert into public.book_domain_requests(requested_by, domain) values ($1, 'dup.example')`, [a])).rowCount).toBe(1)
        }))
        it('DB-BOOK-07 rate limit: 5 requests per hour, the 6th is refused', () => inTx(async () => {
            const a = await mkUser('a')
            await as(a, async () => {
                for (let i = 1; i <= 5; i++) await q(`insert into public.book_domain_requests(domain) values ($1)`, [`shop${i}.example`])
                await expect(d.attempt(() => q(`insert into public.book_domain_requests(domain) values ('shop6.example')`))).rejects.toBeTruthy()
            })
        }))
        it('DB-BOOK-08 visibility: owner and moderator see it, another user / anon do not; clients cannot update or delete', () => inTx(async () => {
            const [a, b, m] = [await mkUser('a'), await mkUser('b'), await mkUser('m')]; await d.setRole(m, 'moderator')
            await q(`insert into public.book_domain_requests(requested_by, domain) values ($1, 'seen.example')`, [a])
            expect(await d.visibleRows(a, 'book_domain_requests', `requested_by = '${a}'`)).toBe(1)
            expect(await d.visibleRows(m, 'book_domain_requests', `requested_by = '${a}'`)).toBe(1)
            expect(await d.visibleRows(b, 'book_domain_requests', `requested_by = '${a}'`)).toBe(0)
            expect(await d.visibleRows(null, 'book_domain_requests', `requested_by = '${a}'`)).toBe(0)
            await expect(as(a, () => q(`update public.book_domain_requests set status = 'approved'`))).rejects.toMatchObject({ code: '42501' })
            await expect(as(a, () => q(`delete from public.book_domain_requests`))).rejects.toMatchObject({ code: '42501' })
        }))
    })

    describe('admin_approve_book_domain', () => {
        const mkReq = async (uid: string, domain: string) =>
            (await q(`insert into public.book_domain_requests(requested_by, domain) values ($1, $2) returning id`, [uid, domain])).rows[0].id as string
        const approve = (uid: string | null, id: string, label: string) => act(uid, () => q('select public.admin_approve_book_domain($1::uuid, $2)', [id, label]))
        it('DB-BOOK-09 non-staff and anon cannot approve (42501)', () => inTx(async () => {
            const [u, a] = [await mkUser('u'), await mkUser('a')]; const id = await mkReq(a, 'x1.example')
            await expect(d.attempt(() => approve(u, id, 'X'))).rejects.toMatchObject({ code: '42501' })
            await expect(d.attempt(() => approve(null, id, 'X'))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-BOOK-10 moderator approves: domain active with the label cut at 30, request marked approved, action logged; a second approval -> request_not_pending', () => inTx(async () => {
            const [m, a] = [await mkUser('m'), await mkUser('a')]; await d.setRole(m, 'moderator')
            const id = await mkReq(a, 'x2.example')
            await approve(m, id, `  ${'L'.repeat(40)}  `)
            const dom = (await q(`select label, is_active from public.book_link_domains where domain = 'x2.example'`)).rows[0]
            expect(dom.is_active).toBe(true); expect(dom.label).toHaveLength(30)
            expect((await q('select status from public.book_domain_requests where id = $1', [id])).rows[0].status).toBe('approved')
            expect((await q(`select count(*)::int as n from public.moderation_log where action = 'book_domain.approve'`)).rows[0].n).toBeGreaterThanOrEqual(1)
            await expect(d.attempt(() => approve(m, id, 'again'))).rejects.toThrow(/request_not_pending/)
        }))
        it('DB-BOOK-11 approving a domain that already exists re-activates it and keeps its label; the new domain accepts links right away', () => inTx(async () => {
            const [m, a] = [await mkUser('m'), await mkUser('a')]; await d.setRole(m, 'moderator')
            await q(`insert into public.book_link_domains(domain, label, is_active) values ('x3.example', 'Old', false)`)
            await approve(m, await mkReq(a, 'x3.example'), 'New')
            expect((await q(`select label, is_active from public.book_link_domains where domain = 'x3.example'`)).rows[0]).toEqual({ label: 'Old', is_active: true })
            const b = await mkBook(a)
            expect((await setLinks(b, [L('https://x3.example/p')])).rowCount).toBe(1)
        }))
    })

    describe('several books per article', () => {
        const mkAll = async (n: number) => { const o = await mkUser('o'); return { o, art: await mkArticle(o), books: await Promise.all(Array.from({ length: n }, () => mkBook(o))) } }
        const positions = async (art: string) => (await q('select book_id, position from public.article_books where article_id = $1 order by position', [art])).rows.map((r) => r.book_id as string)
        const setBooks = (uid: string | null, art: string, ids: string[] | null) => as(uid, () => q('select public.set_article_books($1::uuid, $2::uuid[])', [art, ids]))

        it('DB-BOOK-12 article_books_limit: the 4th book on one article is refused (too_many_books)', () => inTx(async () => {
            const { art, books } = await mkAll(4)
            for (let i = 0; i < 3; i++) await q('insert into public.article_books(article_id, book_id, position) values ($1, $2, $3)', [art, books[i], i])
            await expect(d.attempt(() => q('insert into public.article_books(article_id, book_id, position) values ($1, $2, 3)', [art, books[3]]))).rejects.toThrow(/too_many_books/)
        }))
        it('DB-BOOK-13 set_article_books: replaces the set, position = array order, duplicates keep their first place, null clears', () => inTx(async () => {
            const { o, art, books: [b1, b2, b3] } = await mkAll(3)
            await as(o, async () => {
                await q('select public.set_article_books($1::uuid, $2::uuid[])', [art, [b3, b1, b3, b2]])
                expect(await positions(art)).toEqual([b3, b1, b2])
                await q('select public.set_article_books($1::uuid, $2::uuid[])', [art, [b1]])
                expect(await positions(art)).toEqual([b1])
                await q('select public.set_article_books($1::uuid, $2::uuid[])', [art, null])
                expect(await positions(art)).toEqual([])
            })
        }))
        it('DB-BOOK-14 set_article_books refusals: 4 books, someone else\'s book, unknown book, someone else\'s article, signed out', () => inTx(async () => {
            const { o, art, books } = await mkAll(4)
            const other = await mkUser('x'); const foreign = await mkBook(other)
            await expect(d.attempt(() => setBooks(o, art, books))).rejects.toThrow(/too_many_books/)
            await expect(d.attempt(() => setBooks(o, art, [books[0], foreign]))).rejects.toThrow(/book_not_found/)
            await expect(d.attempt(() => setBooks(o, art, ['00000000-0000-4000-8000-000000000000']))).rejects.toThrow(/book_not_found/)
            await expect(d.attempt(() => setBooks(other, art, [foreign]))).rejects.toThrow(/article_not_found/)
            await expect(d.attempt(() => setBooks(null, art, [books[0]]))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-BOOK-15 a deleted article cannot be edited through set_article_books', () => inTx(async () => {
            const o = await mkUser('o'); const art = await mkArticle(o, { deleted: true }); const b = await mkBook(o)
            await expect(setBooks(o, art, [b])).rejects.toThrow(/article_not_found/)
        }))
    })

    describe('book-covers bucket', () => {
        const bucketRow = async () => (await q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'book-covers'`)).rows[0]
        it('DB-BOOK-16 bucket is public, 2 MiB, jpeg/png/webp only', async (ctx) => {
            const b = await bucketRow(); if (!b) ctx.skip()
            expect(b.public).toBe(true); expect(Number(b.file_size_limit)).toBe(2097152)
            expect([...b.allowed_mime_types].sort()).toEqual(['image/jpeg', 'image/png', 'image/webp'])
        })
        it('DB-BOOK-17 upload only into your own folder; others\' files can be neither changed nor deleted', (ctx) => inTx(async () => {
            if (!(await bucketRow())) ctx.skip()
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            expect((await as(a, () => q(`insert into storage.objects(bucket_id, name) values ('book-covers', $1)`, [`${a}/c.webp`]))).rowCount).toBe(1)
            await expect(d.attempt(() => as(a, () => q(`insert into storage.objects(bucket_id, name) values ('book-covers', $1)`, [`${b}/c.webp`])))).rejects.toMatchObject({ code: '42501' })
            await q(`insert into storage.objects(bucket_id, name) values ('book-covers', $1)`, [`${b}/theirs.webp`])
            expect((await as(a, () => q(`update storage.objects set name = $1 where bucket_id = 'book-covers' and name = $2`, [`${a}/stolen.webp`, `${b}/theirs.webp`]))).rowCount).toBe(0)
            // Supabase blocks raw DELETE on storage.objects (protect_delete trigger) before RLS is even consulted:
            // either 0 rows (RLS) or that error means "a cannot delete b's file". The file must still exist afterwards.
            await d.attempt(() => as(a, () => q(`delete from storage.objects where bucket_id = 'book-covers' and name = $1`, [`${b}/theirs.webp`])))
                .then((r) => expect(r.rowCount).toBe(0))
                .catch((e: Error) => expect(e.message).toMatch(/Direct deletion from storage tables is not allowed/i))
            expect((await q(`select 1 from storage.objects where bucket_id = 'book-covers' and name = $1`, [`${b}/theirs.webp`])).rowCount).toBe(1)
        }))
    })
})
