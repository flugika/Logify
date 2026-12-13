// IT-ARTQ-07: react.cache ทำงานจริงเฉพาะใน React server runtime จึงแทนด้วย memo ตาม argument
// เทสต์นี้ยืนยันว่า getArticle ถูกห่อด้วย cache() (ถ้ามีคนถอดออก เทสต์จะล้ม)
import { describe, expect, it, vi } from 'vitest'
import { getArticle } from './queries'

const h = vi.hoisted(() => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: h.createClient }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: vi.fn() }))
vi.mock('react', async (orig) => ({
    ...(await orig<typeof import('react')>()),
    cache: <A, R>(fn: (arg: A) => R) => {
        const memo = new Map<A, R>()
        return (arg: A) => {
            if (!memo.has(arg)) memo.set(arg, fn(arg))
            return memo.get(arg) as R
        }
    },
}))

describe('getArticle: per-request dedupe (IT-ARTQ-07)', () => {
    it('two calls with the same slug query the DB once', async () => {
        const q = {
            select: () => q, match: () => q, is: () => q, eq: () => q,
            maybeSingle: async () => ({ data: null, error: null }),
        }
        h.createClient.mockResolvedValue({ from: () => q })
        await Promise.all([getArticle('s'), getArticle('s')])
        expect(h.createClient).toHaveBeenCalledTimes(1)
        await getArticle('other')
        expect(h.createClient).toHaveBeenCalledTimes(2)
    })
})
