// apps/web/src/features/auth/lib/queries.test.ts   P1 security (F-B4-01)
// queries.ts holds a SECOND logout() that auth.ts already replaced with a hardened one.
// it.fails = current code is wrong per the spec in auth.ts; flip to it() once queries.ts re-exports auth.ts's logout (or is deleted).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ signOut: vi.fn() }))
vi.mock('next/navigation', () => ({
    redirect: (u: string) => { throw new Error(`NEXT_REDIRECT:${u}`) },
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { signOut: h.signOut } }) }))

import { logout } from './queries'

async function target(p: Promise<unknown>) {
    try { await p } catch (e) { return (e as Error).message.replace('NEXT_REDIRECT:', '') }
    throw new Error('expected redirect')
}

beforeEach(() => { vi.clearAllMocks(); h.signOut.mockResolvedValue({ error: null }) })

describe('queries.ts logout (legacy duplicate of auth.ts logout)', () => {
    it.each([['th', '/th'], ['en', '/en']])('IT-AUTHQ-01 locale %s -> signs out then redirects to %s', async (l, to) => {
        expect(await target(logout(l))).toBe(to)
        expect(h.signOut).toHaveBeenCalledTimes(1)
    })

    for (const l of ['/evil.com', '//evil.com', 'xx']) {
        it.fails(`IT-AUTHQ-02 invalid locale ${JSON.stringify(l)} -> /th`, async () => {
            expect(await target(logout(l))).toBe('/th')
        })
    }

    it.fails('IT-AUTHQ-03 signs out the current device only (default scope is global = every device)', async () => {
        await target(logout('en'))
        expect(h.signOut).toHaveBeenCalledWith({ scope: 'local' })
    })

    it.todo('IT-AUTHQ-04 grep importers of features/auth/lib/queries: if none, delete the file; if UserMenu uses it, switch to auth.ts')
})