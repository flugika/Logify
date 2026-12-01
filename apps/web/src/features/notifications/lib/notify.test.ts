// apps/web/src/features/notifications/lib/notify.test.ts   P1   IT-NOTIF-01..06
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { notifyUser } from './notify'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, service: vi.fn() }))
vi.mock('@/features/subscription/lib/service-client', () => ({ serviceClient: () => h.service() }))
vi.mock('./registry', () => ({ NOTIF_REGISTRY: { sub_past_due: { windowSec: 3600, priority: 'high' } } }))

let sb: SupabaseMock
const T = 'sub_past_due' as never
const args = () => sb.ops('rpc:notify_svc').find((o) => o[0] === 'args')?.[1]
beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.service.mockReset(); h.service.mockImplementation(() => sb.client)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('notifyUser', () => {
    it('IT-NOTIF-01 maps every field to notify_svc; window and priority come from the registry', async () => {
        await notifyUser(T, { to: 'u1', group: 'sub_due:s1', actor: 'u2', target: { type: 'article', id: 'a1' }, payload: { title: 'x' } })
        expect(args()).toEqual({
            p_recipient: 'u1', p_type: 'sub_past_due', p_group: 'sub_due:s1', p_actor: 'u2',
            p_target_type: 'article', p_target_id: 'a1', p_payload: { title: 'x' }, p_window: 3600, p_priority: 'high',
        })
        expect(sb.client.rpc).toHaveBeenCalledTimes(1)
    })
    it('IT-NOTIF-02 optional fields default to null / {}', async () => {
        await notifyUser(T, { to: 'u1', group: 'g' })
        expect(args()).toMatchObject({ p_actor: null, p_target_type: null, p_target_id: null, p_payload: {} })
    })
    it('IT-NOTIF-03 a throwing RPC never reaches the caller (webhook / server action must not fail because of a notification)', async () => {
        sb.client.rpc.mockImplementation(() => { throw new Error('network') })
        await expect(notifyUser(T, { to: 'u1', group: 'g' })).resolves.toBeUndefined()
        expect(console.error).toHaveBeenCalledWith('[notify]', 'sub_past_due', expect.any(Error))
    })
    it('IT-NOTIF-04 serviceClient() itself throwing (missing key) is swallowed too', async () => {
        h.service.mockImplementation(() => { throw new Error('no key') })
        await expect(notifyUser(T, { to: 'u1', group: 'g' })).resolves.toBeUndefined()
    })
    it('IT-NOTIF-06 a type missing from the registry does not throw; it is logged and no RPC is sent', async () => {
        await expect(notifyUser('not_registered' as never, { to: 'u1', group: 'g' })).resolves.toBeUndefined()
        expect(console.error).toHaveBeenCalledWith('[notify]', 'not_registered', expect.any(TypeError))
        expect(sb.client.rpc).not.toHaveBeenCalled()
    })
    // F-B6-01: supabase-js reports failures as { error }, not as an exception, so the try/catch never sees them
    it.fails('IT-NOTIF-05 an RPC error result (e.g. permission denied after a grant change) is logged', async () => {
        sb.on('rpc:notify_svc', { error: { message: 'permission denied for function notify_svc', code: '42501' } })
        await notifyUser(T, { to: 'u1', group: 'g' })
        expect(console.error).toHaveBeenCalled()
    })
})
