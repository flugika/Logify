import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

describe.skipIf(!DB_URL)('DB moderation guards: books / series', () => {
    const d = useDb()
    const { q, as, inTx, mkUser } = d

    it('owner cannot unhide a hidden book', () => inTx(async () => {
        const a = await mkUser('a')
        const { rows } = await q(`insert into public.books(owner_id, title, status) values ($1, 't', 'hidden') returning id`, [a])
        await expect(d.attempt(() => as(a, () => q(`update public.books set status = 'active' where id = $1`, [rows[0].id]))))
            .rejects.toThrow(/status change not allowed/)
    }))

    it('owner cannot restore a deleted series', () => inTx(async () => {
        const a = await mkUser('a')
        const { rows } = await q(`insert into public.series(author_id, title, slug, deleted_at) values ($1, 't', 'dbt-guard', now()) returning id`, [a])
        await expect(d.attempt(() => as(a, () => q('update public.series set deleted_at = null where id = $1', [rows[0].id]))))
            .rejects.toThrow(/restore not allowed/)
    }))
})