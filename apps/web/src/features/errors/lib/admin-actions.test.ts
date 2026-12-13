import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn(), guard: vi.fn(), reval: vi.fn() }))
vi.mock('@/lib/auth/guards', () => ({ requireModerator: m.guard }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: m.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: m.reval }))

import { addErrorNote, deleteErrorGroup, fetchErrorDetail, setErrorStatus } from './admin-actions'

const ID = '3f2b8c1e-0a4d-4e6f-9b1a-2c3d4e5f6a7b'
const item = { id: ID, status: 'ack' }

beforeEach(() => {
  m.rpc.mockReset().mockResolvedValue({ data: item, error: null })
  m.guard.mockReset().mockResolvedValue(undefined)
  m.reval.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('error admin actions', () => {
  it('EACT-01 setErrorStatus calls the RPC, trims the note and revalidates', async () => {
    expect(await setErrorStatus({ id: ID, status: 'ack', note: '  hi  ' })).toEqual({ ok: true, item })
    expect(m.rpc).toHaveBeenCalledWith('admin_errors_set_status', { p_id: ID, p_status: 'ack', p_note: 'hi' })
    expect(m.guard).toHaveBeenCalled()
    expect(m.reval).toHaveBeenCalledWith('/[locale]/admin/support', 'page')
  })
  it('EACT-02 invalid id / status never reach the DB', async () => {
    expect(await setErrorStatus({ id: 'x', status: 'ack' })).toEqual({ ok: false, error: 'not_found' })
    expect(await setErrorStatus({ id: ID, status: 'bogus' as never })).toEqual({ ok: false, error: 'not_found' })
    expect(await addErrorNote({ id: 'x', note: 'a' })).toEqual({ ok: false, error: 'not_found' })
    expect(await deleteErrorGroup({ id: 'x', note: 'abc' })).toEqual({ ok: false, error: 'not_found' })
    expect(await fetchErrorDetail('x')).toEqual({ ok: false, error: 'not_found' })
    expect(m.rpc).not.toHaveBeenCalled()
  })
  it.each([
    [{ code: '42501', message: 'forbidden' }, 'forbidden'],
    [{ message: 'error_not_found' }, 'not_found'],
    [{ message: 'bad_status' }, 'bad_status'],
    [{ message: 'note_required' }, 'note_required'],
    [{ message: 'weird' }, 'failed'],
  ])('EACT-03 maps %j -> %s and does not revalidate', async (err, code) => {
    m.rpc.mockResolvedValue({ data: null, error: err })
    expect(await addErrorNote({ id: ID, note: 'x' })).toEqual({ ok: false, error: code })
    expect(m.reval).not.toHaveBeenCalled()
  })
  it('EACT-04 deleteErrorGroup returns the id', async () => {
    m.rpc.mockResolvedValue({ data: { id: ID }, error: null })
    expect(await deleteErrorGroup({ id: ID, note: ' because ' })).toEqual({ ok: true, id: ID })
    expect(m.rpc).toHaveBeenCalledWith('admin_errors_delete', { p_id: ID, p_note: 'because' })
  })
  it('EACT-05 fetchErrorDetail is read-only (no revalidate) and returns data', async () => {
    m.rpc.mockResolvedValue({ data: { item, stack: 's', occurrences: [], events: [] }, error: null })
    expect(await fetchErrorDetail(ID)).toMatchObject({ ok: true, data: { stack: 's' } })
    expect(m.reval).not.toHaveBeenCalled()
  })
  it('EACT-06 a failed guard aborts before any DB call', async () => {
    m.guard.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
    await expect(setErrorStatus({ id: ID, status: 'ack' })).rejects.toThrow()
    expect(m.rpc).not.toHaveBeenCalled()
  })
})
