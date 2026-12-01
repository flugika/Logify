import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createClient } from '@/lib/supabase/server'
import { createSupabaseMock, type SupabaseMock } from '../../../tests/mocks/supabase'
import { getAuthUser, getCurrentUserId, getSession } from './session'

vi.mock('react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('react')>()),
    cache: <T,>(fn: T) => fn,
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

const USER = { id: 'u1', email: 'a@example.com' }
const ROW = { username: 'somchai', pen_name: 'สมชาย ✨', avatar_path: null, role: 'moderator' }
const GUEST = { user: null, profile: null, role: 'guest' }

let sb: SupabaseMock
beforeEach(() => {
    sb = createSupabaseMock()
    vi.mocked(createClient).mockReset().mockResolvedValue(sb.client as never)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('getAuthUser', () => {
    it('UT-SESS-01 returns null for a guest', async () => {
        await expect(getAuthUser()).resolves.toBeNull()
        await expect(getCurrentUserId()).resolves.toBeNull()
    })

    it('UT-SESS-02 returns the user and the id', async () => {
        sb.setUser(USER)
        await expect(getAuthUser()).resolves.toEqual(USER)
        await expect(getCurrentUserId()).resolves.toBe('u1')
    })
})

describe('getSession', () => {
    it('UT-SESS-03 gives a guest session without reading the users table', async () => {
        await expect(getSession()).resolves.toEqual(GUEST)
        expect(sb.client.from).not.toHaveBeenCalled()
    })

    it('UT-SESS-04 returns the profile and the database role', async () => {
        sb.setUser(USER)
        sb.on('from:users', { data: ROW })
        await expect(getSession()).resolves.toEqual({ user: USER, profile: ROW, role: 'moderator' })
    })

    it('UT-SESS-05 reads only the row of the signed-in user', async () => {
        sb.setUser(USER)
        sb.on('from:users', { data: ROW })
        await getSession()
        expect(sb.ops('from:users')).toContainEqual(['eq', 'id', 'u1'])
    })

    it('UT-SESS-06 treats a null role as user', async () => {
        sb.setUser(USER)
        sb.on('from:users', { data: { ...ROW, role: null } })
        await expect(getSession()).resolves.toMatchObject({ role: 'user', profile: { role: 'user' } })
    })

    it('UT-SESS-07 never raises privileges when the profile fails to load', async () => {
        sb.setUser(USER)
        sb.on('from:users', { error: { message: 'boom' } })
        await expect(getSession()).resolves.toEqual({ user: USER, profile: null, role: 'user' })
        expect(console.error).toHaveBeenCalled()
    })

    // GAP F-10: a soft-deleted user is not filtered out here. RLS may or may not hide the row.
    it.fails('UT-SESS-08 excludes soft-deleted users from the profile query', async () => {
        sb.setUser(USER)
        sb.on('from:users', { data: ROW })
        await getSession()
        expect(sb.ops('from:users')).toContainEqual(['is', 'deleted_at', null])
    })
})
