import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn(), guard: vi.fn(), cap: vi.fn() }))
vi.mock('@/lib/auth/guards', () => ({ requireModerator: m.guard }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: m.rpc }) }))
vi.mock('@/lib/errors/capture', () => ({ captureServerError: m.cap }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { fetchSupportDetail, revealSupportEmail, setSupportStatus } from './admin-actions'

const ID = '3f2b8c1e-0a4d-4e6f-9b1a-2c3d4e5f6a7b'

beforeEach(() => {
  m.rpc.mockReset(); m.guard.mockReset().mockResolvedValue(undefined); m.cap.mockReset().mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('support actions -> error monitor', () => {
  it('SUP-CAP-01 an unexpected failure is recorded once as an action error with its location', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: 'connection reset' } })
    expect(await setSupportStatus({ id: ID, status: 'read' })).toEqual({ ok: false, error: 'failed' })
    expect(m.cap).toHaveBeenCalledTimes(1)
    expect(m.cap.mock.calls[0][1]).toEqual({ kind: 'action', ctx: { where: 'support:admin_support_set_status' } })
    expect(console.error).toHaveBeenCalledWith('[support:admin_support_set_status]', { message: 'connection reset' })
  })
  it.each([
    [{ code: '42501', message: 'forbidden' }, 'forbidden'],
    [{ message: 'ticket_not_found' }, 'not_found'],
    [{ message: 'bad_status' }, 'bad_status'],
    [{ message: 'note_required' }, 'note_required'],
  ])('SUP-CAP-02 expected outcome %j (%s) is NOT recorded', async (err, code) => {
    m.rpc.mockResolvedValue({ data: null, error: err })
    expect(await setSupportStatus({ id: ID, status: 'read' })).toEqual({ ok: false, error: code })
    expect(m.cap).not.toHaveBeenCalled()
  })
  it('SUP-CAP-03 reveal / detail failures are recorded with their own location; success records nothing', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    expect(await revealSupportEmail(ID)).toEqual({ ok: false, error: 'failed' })
    expect(await fetchSupportDetail(ID)).toEqual({ ok: false, error: 'failed' })
    expect(m.cap.mock.calls.map((c) => (c[1] as { ctx: { where: string } }).ctx.where))
      .toEqual(['support:admin_support_reveal_email', 'support:admin_support_get'])
    m.cap.mockClear()
    m.rpc.mockResolvedValue({ data: 'a@b.test', error: null })
    expect(await revealSupportEmail(ID)).toEqual({ ok: true, email: 'a@b.test' })
    expect(m.cap).not.toHaveBeenCalled()
  })
})
