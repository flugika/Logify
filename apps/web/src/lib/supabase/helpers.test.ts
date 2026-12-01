// apps/web/src/lib/supabase/helpers.test.ts   P2   IT-SBH-01..03
import { describe, expect, it } from 'vitest'
import { createSupabaseMock } from '../../../tests/mocks/supabase'
import { idBySlug } from './helpers'

const sbOf = () => { const m = createSupabaseMock(); return { m, sb: m.client as never } }

describe('idBySlug', () => {
    it('IT-SBH-01 looks the slug up in the given table and returns the id', async () => {
        const { m, sb } = sbOf(); m.on('from:moods', { data: { id: 7 } })
        expect(await idBySlug(sb, 'moods', 'calm')).toBe(7)
        expect(m.ops('from:moods')).toEqual([['select', 'id'], ['eq', 'slug', 'calm'], ['maybeSingle']])
    })
    it('IT-SBH-02 unknown slug -> null (not 0, not an error)', async () => {
        const { m, sb } = sbOf(); m.on('from:categories', { data: null })
        expect(await idBySlug(sb, 'categories', 'nope')).toBeNull()
    })
    it('IT-SBH-03 a DB error is thrown', async () => {
        const { m, sb } = sbOf(); m.on('from:moods', { error: { message: 'down' } })
        await expect(idBySlug(sb, 'moods', 'x')).rejects.toMatchObject({ message: 'down' })
    })
})
