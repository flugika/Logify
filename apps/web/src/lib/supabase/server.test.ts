// apps/web/src/lib/supabase/server.test.ts   P1   IT-SBS-01..04
import { cookies } from 'next/headers'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from './server'

const h = vi.hoisted(() => ({ create: vi.fn(() => ({ marker: 'server' })) }))
vi.mock('@supabase/ssr', () => ({ createServerClient: h.create }))

/* eslint-disable @typescript-eslint/no-explicit-any */
const store = { getAll: vi.fn(), set: vi.fn() }
const adapter = () => (h.create.mock.calls as any[][])[0][2].cookies as { getAll: () => unknown; setAll: (l: any[]) => void }

beforeEach(() => {
    h.create.mockClear(); store.getAll.mockReset(); store.set.mockReset()
    vi.mocked(cookies).mockResolvedValue(store as never)
})

describe('server createClient', () => {
    it('IT-SBS-01 built from the public URL and the anon key (never the service key)', async () => {
        await createClient()
        const [url, key] = (h.create.mock.calls as any[][])[0]
        expect(url).toBe(process.env.NEXT_PUBLIC_SUPABASE_URL); expect(key).toBe(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
        expect(key).not.toBe(process.env.SUPABASE_SERVICE_ROLE_KEY)
    })
    it('IT-SBS-02 getAll reads the request cookie store', async () => {
        store.getAll.mockReturnValue([{ name: 'a', value: '1' }])
        await createClient()
        expect(adapter().getAll()).toEqual([{ name: 'a', value: '1' }])
    })
    it('IT-SBS-03 setAll writes every cookie with its options', async () => {
        await createClient()
        adapter().setAll([{ name: 'a', value: '1', options: { path: '/' } }, { name: 'b', value: '2', options: { httpOnly: true } }])
        expect(store.set).toHaveBeenNthCalledWith(1, 'a', '1', { path: '/' })
        expect(store.set).toHaveBeenNthCalledWith(2, 'b', '2', { httpOnly: true })
    })
    it('IT-SBS-04 setAll inside a Server Component (cookies are read-only) is swallowed, not thrown', async () => {
        store.set.mockImplementation(() => { throw new Error('Cookies can only be modified in a Server Action or Route Handler') })
        await createClient()
        expect(() => adapter().setAll([{ name: 'a', value: '1', options: {} }])).not.toThrow()
    })
})
