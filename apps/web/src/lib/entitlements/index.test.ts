import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/auth/session'
import { createSupabaseMock, type SbResult, type SupabaseMock } from '../../../tests/mocks/supabase'
import {
    featureFromDbError, featureLimit, getCapabilities, getEntitlements, hasFeature, requireFeature, withinLimit,
    type Entitlements,
} from './index'

// React.cache is request-scoped framework behaviour; pass through so every test starts clean.
vi.mock('react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('react')>()),
    cache: <T,>(fn: T) => fn,
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/auth/session', () => ({ getAuthUser: vi.fn() }))

const PLUS: Entitlements = {
    plan: 'plus',
    features: {
        'article.series': { enabled: true, value: null },
        'share.hd': { enabled: false, value: null },
        'collection.max_count': { enabled: true, value: 20 },
        'workspace.max_count': { enabled: true, value: -1 },
    },
}
const NONE = { plan: 'guest', features: {} }

let sb: SupabaseMock
const signedIn = (result: SbResult) => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'u1' } as never)
    sb.on('rpc:my_entitlements', result)
}

beforeEach(() => {
    sb = createSupabaseMock()
    vi.mocked(createClient).mockReset().mockResolvedValue(sb.client as never)
    vi.mocked(getAuthUser).mockReset().mockResolvedValue(null)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('getEntitlements', () => {
    it('IT-ENT-01 gives a guest nothing without calling the database', async () => {
        await expect(getEntitlements()).resolves.toEqual(NONE)
        expect(createClient).not.toHaveBeenCalled()
    })

    it('IT-ENT-02 returns the RPC payload for a signed-in user', async () => {
        signedIn({ data: PLUS })
        await expect(getEntitlements()).resolves.toEqual(PLUS)
    })

    it('IT-ENT-03 calls my_entitlements without sending a user id', async () => {
        signedIn({ data: PLUS })
        await getEntitlements()
        expect(sb.client.rpc.mock.calls).toEqual([['my_entitlements']])
    })

    it('IT-ENT-04 fails closed and logs when the RPC returns an error', async () => {
        signedIn({ data: PLUS, error: { message: 'boom' } })
        await expect(getEntitlements()).resolves.toEqual(NONE)
        expect(console.error).toHaveBeenCalledWith('[getEntitlements]', { message: 'boom' })
    })

    it('IT-ENT-05 fails closed when the RPC returns no data', async () => {
        signedIn({ data: null })
        await expect(getEntitlements()).resolves.toEqual(NONE)
    })

    it('IT-ENT-06 rejects and never queries when the session lookup throws', async () => {
        vi.mocked(getAuthUser).mockRejectedValue(new Error('timeout'))
        await expect(getEntitlements()).rejects.toThrow('timeout')
        expect(createClient).not.toHaveBeenCalled()
    })

    // Regression F-05: a malformed payload must deny, not throw.
    it('IT-ENT-07 denies instead of crashing when the payload has no features', async () => {
        signedIn({ data: { plan: 'plus' } })
        await expect(hasFeature('article.series')).resolves.toBe(false)
    })
})

describe('hasFeature and requireFeature', () => {
    it('IT-ENT-08 allows an enabled feature', async () => {
        signedIn({ data: PLUS })
        await expect(requireFeature('article.series')).resolves.toEqual({ ok: true })
    })

    it.each(['share.hd', 'share.presets'] as const)('IT-ENT-09 denies the disabled or missing feature %s', async (key) => {
        signedIn({ data: PLUS })
        await expect(requireFeature(key)).resolves.toEqual({ ok: false, error: 'feature_required', feature: key })
    })

    it.each(['true', 1, null])('IT-ENT-10 denies when enabled is %j and not boolean true', async (enabled) => {
        signedIn({ data: { plan: 'x', features: { 'share.hd': { enabled, value: null } } } })
        await expect(hasFeature('share.hd')).resolves.toBe(false)
    })
})

describe('featureLimit', () => {
    it.each([
        [{ enabled: true, value: 20 }, 20],
        [{ enabled: true, value: 0 }, 0],
        [{ enabled: true, value: -1 }, -1],
        [{ enabled: false, value: 20 }, 0],
        [{ enabled: false, value: -1 }, 0],
        [{ enabled: true, value: null }, 0],
        [{ enabled: true, value: '20' }, 0],
        [undefined, 0],
    ])('IT-ENT-12 reads %j as %i', async (entry, expected) => {
        signedIn({ data: { plan: 'x', features: { 'collection.max_count': entry } } })
        await expect(featureLimit('collection.max_count')).resolves.toBe(expected)
    })
})

describe('withinLimit', () => {
    it.each([
        [3, 2, true], [3, 3, false], [3, 4, false],
        [0, 0, false], [-1, 0, true], [-1, 1_000_000, true], [-2, 0, false],
    ])('UT-ENT-12 withinLimit(%i, %i) is %s', (limit, used, expected) => {
        expect(withinLimit(limit, used)).toBe(expected)
    })
})

describe('getCapabilities', () => {
    it('IT-ENT-16 returns one boolean per requested key from a single RPC call', async () => {
        signedIn({ data: PLUS })
        await expect(getCapabilities(['article.series', 'share.hd', 'share.presets'] as const))
            .resolves.toEqual({ 'article.series': true, 'share.hd': false, 'share.presets': false })
        expect(sb.client.rpc).toHaveBeenCalledTimes(1)
    })

    it('IT-ENT-17 denies every requested key to a guest', async () => {
        await expect(getCapabilities(['article.series'] as const)).resolves.toEqual({ 'article.series': false })
    })
})

describe('featureFromDbError', () => {
    it('UT-ENT-18 extracts a known key', () => {
        expect(featureFromDbError('feature_required:share.presets')).toBe('share.presets')
    })

    it.each([
        undefined, '', 'boom', 'feature_required:', 'feature_required:unknown.key', 'feature_required:constructor',
        'ERROR: feature_required:share.hd', 'feature_required:share.hd extra',
    ])('UT-ENT-19 returns null for %j', (message) => {
        expect(featureFromDbError(message)).toBeNull()
    })
})
