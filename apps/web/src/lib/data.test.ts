// apps/web/src/lib/data.test.ts   P2   UT-DATA-01
// data.ts is a barrel: it must keep re-exporting everything the pages import from '@/lib/data'.
// The test compares the barrel with its sources, so a new export in any source is covered automatically
// and a removed/renamed export (or two sources exporting the same name) is caught.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }))

import * as barrel from './data'
import * as taxonomy from './taxonomy'
import * as articles from '@/features/articles/lib/queries'
import * as music from '@/features/music/lib/queries'
import * as books from '@/features/books/lib/queries'
import * as profile from '@/features/profile/lib/queries'
import * as auth from '@/features/auth/lib/queries'

const sources = { taxonomy, articles, music, books, profile, auth } as Record<string, Record<string, unknown>>

describe('@/lib/data barrel', () => {
    it.each(Object.keys(sources))('UT-DATA-01 re-exports every runtime export of %s unchanged', (name) => {
        const keys = Object.keys(sources[name])
        expect(keys.length, `${name} has no runtime exports`).toBeGreaterThan(0)
        for (const k of keys) expect((barrel as Record<string, unknown>)[k], `${name}.${k}`).toBe(sources[name][k])
    })
    it('UT-DATA-02 taxonomy helpers are reachable from the barrel (used by the write form and filters)', () => {
        for (const k of ['getCategories', 'getMoods', 'getActiveMoods', 'getAllMoods']) expect(typeof (barrel as Record<string, unknown>)[k], k).toBe('function')
    })
})
