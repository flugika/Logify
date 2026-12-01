// apps/web/src/lib/supabase/admin.test.ts   P0   IT-SBA-01..03
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAdminClient } from './admin'

const h = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({ createClient: h.create }))
beforeEach(() => { h.create.mockReset(); h.create.mockReturnValue({ marker: 'client' }) })

describe('createAdminClient', () => {
    it('IT-SBA-01 uses the SERVICE ROLE key (not the anon key) with no persisted session', () => {
        expect(createAdminClient()).toEqual({ marker: 'client' })
        expect(h.create).toHaveBeenCalledWith(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
            auth: { persistSession: false, autoRefreshToken: false },
        })
        expect(h.create.mock.calls[0][1]).not.toBe(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    })
    it('IT-SBA-02 a new client per call (no shared mutable client between requests)', () => {
        h.create.mockImplementation(() => ({}))
        expect(createAdminClient()).not.toBe(createAdminClient())
    })
    it('IT-SBA-03 the module is guarded by "server-only" (a client component importing it fails the build)', async () => {
        const fs = await import('node:fs/promises')
        const src = await fs.readFile(new URL('./admin.ts', import.meta.url), 'utf8')
        expect(src).toMatch(/^import 'server-only'/m)
    })
})
