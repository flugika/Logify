// apps/web/tests/db/profile.db.test.ts   P1  DB-PROF-01..05  (not yet run against a real DB)
// 20261021000008_profile_image.sql (cover_path + profile-images bucket), tagline limit, soft-deleted users (F-NEW-17/18/19).
// Avatar/cover URL validation (own folder, other host, "..") already lives in integrity.db.test.ts DB-INT-11/12, bucket listing in DB-INT-17.
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding (docs/test-findings.md).
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

describe.skipIf(!DB_URL)('DB profile (DB-PROF)', () => {
    const d = useDb()
    const { q, as, inTx, mkUser, mkArticle, attempt } = d
    const bucketRow = async () => (await q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'profile-images'`)).rows[0]
    const put = (name: string) => q(`insert into storage.objects(bucket_id, name) values ('profile-images', $1)`, [name])

    it('DB-PROF-01 users.cover_path exists (text, nullable); bucket profile-images is public, 5 MiB, jpeg/png/webp only', async (ctx) => {
        const { rows } = await q(`select data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'cover_path'`)
        expect(rows).toEqual([{ data_type: 'text', is_nullable: 'YES' }])
        const b = await bucketRow(); if (!b) ctx.skip()
        expect(b.public).toBe(true); expect(Number(b.file_size_limit)).toBe(5242880)
        expect([...b.allowed_mime_types].sort()).toEqual(['image/jpeg', 'image/png', 'image/webp'])
    })

    it('DB-PROF-02 storage policies: upload only into own folder; others\' files cannot be renamed, nor moved into someone else\'s folder; delete policy is folder-scoped', (ctx) => inTx(async () => {
        if (!(await bucketRow())) ctx.skip()
        const [a, b] = [await mkUser('a'), await mkUser('b')]
        expect((await as(a, () => put(`${a}/p.webp`))).rowCount).toBe(1)
        await expect(attempt(() => as(a, () => put(`${b}/p.webp`)))).rejects.toMatchObject({ code: '42501' })
        await expect(attempt(() => as(null, () => put(`${a}/anon.webp`)))).rejects.toMatchObject({ code: '42501' })
        await put(`${b}/theirs.webp`); await put(`${a}/mine.webp`)
        expect((await as(a, () => q(`update storage.objects set name = $1 where bucket_id = 'profile-images' and name = $2`, [`${a}/stolen.webp`, `${b}/theirs.webp`]))).rowCount).toBe(0)
        // moving your own file into another folder must fail too (WITH CHECK falls back to the USING expression)
        await expect(attempt(() => as(a, () => q(`update storage.objects set name = $1 where bucket_id = 'profile-images' and name = $2`, [`${b}/planted.webp`, `${a}/mine.webp`])))).rejects.toMatchObject({ code: '42501' })
        expect((await as(a, () => q(`update storage.objects set name = $1 where bucket_id = 'profile-images' and name = $2`, [`${a}/renamed.webp`, `${a}/mine.webp`]))).rowCount).toBe(1)
        // raw DELETE on storage.objects is blocked by Supabase itself, so check the policy definition instead
        const { rows } = await q(`select qual from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd = 'DELETE' and qual like '%profile-images%'`)
        expect(rows.length).toBeGreaterThan(0)
        for (const r of rows) expect(r.qual).toMatch(/foldername/)
    }))

    it('DB-PROF-03 tagline: 50 characters accepted, 51 rejected (= TAGLINE_MAX in profile-form.ts); 26 emoji (52 UTF-16 units) are accepted because the DB counts characters', () => inTx(async () => {
        const a = await mkUser('a')
        const set = (v: string) => as(a, () => q('update public.users set tagline = $2 where id = $1', [a, v]))
        expect((await set('x'.repeat(50))).rowCount).toBe(1)
        await expect(attempt(() => set('x'.repeat(51)))).rejects.toBeTruthy()
        expect((await set('😀'.repeat(26))).rowCount).toBe(1)
    }))

    // F-NEW-18: what happens to a profile and its articles when the account is soft-deleted (users.deleted_at)
    it('DB-PROF-04 a soft-deleted user\'s profile row is not readable by anon', () => inTx(async () => {
        const [a, gone] = [await mkUser('a'), await mkUser('g')]
        await q('update public.users set deleted_at = now() where id = $1', [gone])
        expect(await d.visibleRows(null, 'users', `id = '${a}'`)).toBe(1)
        expect(await d.visibleRows(null, 'users', `id = '${gone}'`)).toBe(0)
    }))
    // F-NEW-18 CONFIRMED on first run: the article stays readable after its author is soft-deleted. Remove `.fails` once the policy / deletion flow hides them.
    it('DB-PROF-05 articles of a soft-deleted user are not readable by anon or by other users (F-NEW-18: getFeed / getArticle do not filter author.deleted_at)', () => inTx(async () => {
        const [gone, reader] = [await mkUser('g'), await mkUser('r')]
        const art = await mkArticle(gone)
        expect(await d.visibleRows(null, 'articles', `id = '${art}'`)).toBe(1)   // sanity: visible before the deletion
        await q('update public.users set deleted_at = now() where id = $1', [gone])
        expect(await d.visibleRows(null, 'articles', `id = '${art}'`)).toBe(0)
        expect(await d.visibleRows(reader, 'articles', `id = '${art}'`)).toBe(0)
    }))
})
