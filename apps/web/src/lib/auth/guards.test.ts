import { describe, it, expect, vi, beforeEach } from 'vitest'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/auth/session'
import { createSupabaseMock, type SbResult, type SupabaseMock } from '../../../tests/mocks/supabase'
import { isAdmin, isModerator, requireAdmin, requireModerator, requireUser } from './guards'

vi.mock('react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('react')>()),
    cache: <T,>(fn: T) => fn,
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/auth/session', () => ({ getAuthUser: vi.fn() }))

let sb: SupabaseMock
beforeEach(() => {
    sb = createSupabaseMock()
    vi.mocked(createClient).mockReset().mockResolvedValue(sb.client as never)
    vi.mocked(getAuthUser).mockReset().mockResolvedValue(null)
    vi.mocked(notFound).mockClear()
    vi.mocked(redirect).mockClear()
})

describe.each([
    ['is_moderator', isModerator, requireModerator],
    ['is_admin', isAdmin, requireAdmin],
] as const)('%s guard', (rpc, check, guard) => {
    it('UT-GUARD-01 asks the database with no arguments', async () => {
        await check()
        expect(sb.client.rpc.mock.calls).toEqual([[rpc]])
    })

    it('UT-GUARD-02 lets the user through on boolean true', async () => {
        sb.on(`rpc:${rpc}`, { data: true })
        await expect(guard()).resolves.toBeUndefined()
        expect(notFound).not.toHaveBeenCalled()
    })

    it.each<SbResult>([
        { data: false }, { data: null }, { data: 'true' }, { data: 1 }, { data: {} },
        { error: { message: 'boom' } },
    ])('UT-GUARD-03 answers not found for %j', async (result) => {
        sb.on(`rpc:${rpc}`, result)
        await expect(guard()).rejects.toThrow('NEXT_NOT_FOUND')
    })
})

describe('requireUser', () => {
    it('UT-GUARD-04 returns the signed-in user', async () => {
        vi.mocked(getAuthUser).mockResolvedValue({ id: 'u1' } as never)
        await expect(requireUser('th', '/th/write')).resolves.toEqual({ id: 'u1' })
        expect(redirect).not.toHaveBeenCalled()
    })

    it('UT-GUARD-05 sends a guest to login with the encoded return path', async () => {
        await expect(requireUser('en', '/en/a/สวัสดี?x=1&y=2')).rejects.toThrow('NEXT_REDIRECT')
        expect(redirect).toHaveBeenCalledWith(`/en/login?next=${encodeURIComponent('/en/a/สวัสดี?x=1&y=2')}`)
    })

    it('UT-GUARD-06 does not let the request through when the session lookup throws', async () => {
        vi.mocked(getAuthUser).mockRejectedValue(new Error('timeout'))
        await expect(requireUser('th', '/th/write')).rejects.toThrow('timeout')
    })
})
