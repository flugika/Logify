// apps/web/src/features/reports/lib/queries.test.ts   P1   IT-REPQ-01..03
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { getAdminReports } from './queries'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const h = vi.hoisted(() => ({ sb: null as any }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.sb.client }))

let sb: SupabaseMock
beforeEach(() => { sb = createSupabaseMock(); h.sb = sb })
const args = () => sb.ops('rpc:admin_reports_queue').find((o) => o[0] === 'args')?.[1]

describe('getAdminReports', () => {
    it('IT-REPQ-01 defaults to pending; forwards the status; null -> []', async () => {
        expect(await getAdminReports()).toEqual([]); expect(args()).toEqual({ p_status: 'pending' })
        sb.on('rpc:admin_reports_queue', { data: [{ article_id: 'a' }] })
        expect(await getAdminReports('resolved' as never)).toEqual([{ article_id: 'a' }]); expect(args()).toEqual({ p_status: 'resolved' })
    })
    it('IT-REPQ-02 errors (including 42501 for non-staff) are thrown, not turned into an empty queue', async () => {
        sb.on('rpc:admin_reports_queue', { error: { message: 'forbidden', code: '42501' } })
        await expect(getAdminReports()).rejects.toMatchObject({ code: '42501' })
    })
    it('IT-REPQ-03 the queue never selects article content (fetched on demand)', async () => {
        await getAdminReports()
        expect(sb.client.from).not.toHaveBeenCalled()
    })
})
