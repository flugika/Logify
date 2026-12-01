// apps/web/src/features/reading/lib/actions.test.ts   P1   IT-READ-A01..07
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { resetReadingProfile, setPersonalization } from './actions'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, create: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => h.create() }))

let sb: SupabaseMock
const SET = 'rpc:set_reading_personalization', RESET = 'rpc:reset_reading_profile'
beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    sb.setUser({ id: 'u1' })
    h.create.mockReset(); h.create.mockImplementation(async () => sb.client)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('setPersonalization / resetReadingProfile', () => {
    it('IT-READ-A01 sends the desired state (not a toggle); ok:true passes through', async () => {
        sb.on(SET, { data: { ok: true } })
        expect(await setPersonalization(false)).toEqual({ ok: true })
        expect(sb.ops(SET).find((o) => o[0] === 'args')![1]).toEqual({ p_on: false })
        await setPersonalization(true)
        expect(sb.ops(SET).find((o) => o[0] === 'args')![1]).toEqual({ p_on: true })
    })
    it.each([[1], ['true'], [null], [undefined]])('IT-READ-A02 non-boolean %j -> error, no RPC', async (v) => {
        expect(await setPersonalization(v as never)).toEqual({ ok: false, code: 'error' })
        expect(sb.client.rpc).not.toHaveBeenCalled()
    })
    it.each([
        [{ ok: false, code: 'login' }, 'login'], [{ ok: false, code: 'rate_limited' }, 'rate_limited'],
        [{ ok: false, code: 'weird' }, 'error'], [{ ok: false }, 'error'], [{ ok: 'yes' }, 'error'],
    ])('IT-READ-A03 RPC payload %j -> code %s', async (data, code) => {
        sb.on(SET, { data })
        expect(await setPersonalization(true)).toEqual({ ok: false, code })
    })
    it.each([[null], ['str'], [42]])('IT-READ-A04 RPC data %j -> error', async (data) => {
        sb.on(SET, { data })
        expect(await setPersonalization(true)).toEqual({ ok: false, code: 'error' })
    })
    it('IT-READ-A05 RPC error object -> error code, logged without the full error', async () => {
        sb.on(RESET, { error: { message: 'boom' } })
        expect(await resetReadingProfile()).toEqual({ ok: false, code: 'error' })
        expect(console.error).toHaveBeenCalledWith('[reset_reading_profile]', 'boom')
    })
    it('IT-READ-A06 an exception (cookies / client creation) never escapes', async () => {
        h.create.mockRejectedValue(new Error('no request scope'))
        expect(await setPersonalization(true)).toEqual({ ok: false, code: 'error' })
        expect(await resetReadingProfile()).toEqual({ ok: false, code: 'error' })
    })
    it('IT-READ-A07 reset calls its RPC with no arguments and returns ok', async () => {
        sb.on(RESET, { data: { ok: true } })
        expect(await resetReadingProfile()).toEqual({ ok: true })
        expect(sb.client.rpc).toHaveBeenCalledWith('reset_reading_profile', undefined)
    })
    it('IT-READ-A08 no signed-in user -> login, and the RPC is never called', async () => {
        sb.setUser(null)
        expect(await setPersonalization(true)).toEqual({ ok: false, code: 'login' })
        expect(await resetReadingProfile()).toEqual({ ok: false, code: 'login' })
        expect(sb.client.rpc).not.toHaveBeenCalled()
    })
})
