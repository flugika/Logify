// apps/web/src/features/support/lib/queries.test.ts   P1   IT-SUP-Q (reads for the staff inbox; guard is in the RPC, see DB-SUP)
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { getSupportQueue, getSupportStaff } from './queries'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const h = vi.hoisted(() => ({ sb: null as any }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.sb.client }))

let sb: SupabaseMock
beforeEach(() => { sb = createSupabaseMock(); h.sb = sb })
const args = (key: string) => sb.ops(key).find((o) => o[0] === 'args')?.[1]

describe('support queries', () => {
    it('IT-SUP-Q01 getSupportQueue: inbox by default, trash with deleted=true, null -> []', async () => {
        expect(await getSupportQueue()).toEqual([])
        expect(args('rpc:admin_support_queue')).toEqual({ p_deleted: false })
        sb.on('rpc:admin_support_queue', { data: [{ id: 'a' }] })
        expect(await getSupportQueue(true)).toEqual([{ id: 'a' }])
        expect(args('rpc:admin_support_queue')).toEqual({ p_deleted: true })
    })
    it('IT-SUP-Q02 errors are thrown (page shows its error boundary), including the RPC 42501 for non-staff', async () => {
        sb.on('rpc:admin_support_queue', { error: { message: 'forbidden', code: '42501' } })
        await expect(getSupportQueue()).rejects.toMatchObject({ code: '42501' })
        sb.on('rpc:admin_support_staff', { error: { message: 'x', code: '42501' } })
        await expect(getSupportStaff()).rejects.toMatchObject({ code: '42501' })
    })
    it('IT-SUP-Q03 getSupportStaff: calls admin_support_staff without arguments; null -> []', async () => {
        expect(await getSupportStaff()).toEqual([])
        expect(sb.client.rpc).toHaveBeenCalledWith('admin_support_staff')
    })
})
