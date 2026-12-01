// apps/web/src/lib/supabase/client.test.ts   P2   IT-SBC-01
import { expect, it, vi } from 'vitest'
import { createClient } from './client'

const h = vi.hoisted(() => ({ create: vi.fn(() => ({ marker: 'browser' })) }))
vi.mock('@supabase/ssr', () => ({ createBrowserClient: h.create }))

it('IT-SBC-01 browser client is built from the public URL and the ANON key only (never the service key)', () => {
    expect(createClient()).toEqual({ marker: 'browser' })
    const call = (h.create.mock.calls as unknown as string[][])[0]
    expect(call).toEqual([process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY])
    expect(JSON.stringify(call)).not.toContain(process.env.SUPABASE_SERVICE_ROLE_KEY!)
})
