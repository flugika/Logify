import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

describe.skipIf(!DB_URL)('DB public definer functions', () => {
    const { q, inTx, mkUser, mkArticle } = useDb()

    it('_author_active is false once the account is deleted', () => inTx(async () => {
        const a = await mkUser('a')
        const active = async () => (await q('select public._author_active($1) as ok', [a])).rows[0].ok
        expect(await active()).toBe(true)
        await q('update public.users set deleted_at = now() where id = $1', [a])
        expect(await active()).toBe(false)
    }))

    it('resolve_share_link does not leak hidden content', () => inTx(async () => {
        const a = await mkUser('a'); const art = await mkArticle(a)
        await q(`update public.articles set status = 'published', visibility = 'public', ownership_confirmed_at = now() where id = $1`, [art])
        const slug = (await q('select slug from public.articles where id = $1', [art])).rows[0].slug
        await q(`insert into public.share_links(code, article_id, actor_key, query, sig) values ('0db70001', $1, $2, 'q', null)`, [art, `u:${a}`])
        const found = async () => (await q('select * from public.resolve_share_link($1, $2)', ['0db70001', slug])).rowCount

        expect(await found()).toBe(1)
        for (const [hide, undo] of [[`status = 'draft'`, `status = 'published'`], [`visibility = (select v from unnest(enum_range(null::public.article_visibility)) v where v <> 'public' limit 1)`, `visibility = 'public'`], ['deleted_at = now()', 'deleted_at = null']]) {
            await q(`update public.articles set ${hide} where id = $1`, [art])
            expect(await found(), hide).toBe(0)
            await q(`update public.articles set ${undo} where id = $1`, [art])
        }
        await q('update public.users set deleted_at = now() where id = $1', [a])
        expect(await found(), 'deleted author').toBe(0)
    }))
})