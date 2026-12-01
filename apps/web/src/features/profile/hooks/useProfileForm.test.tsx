// apps/web/src/features/profile/hooks/useProfileForm.test.tsx   P1   UT-UPF-01..   (dom project)
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProfileForm } from '../lib/profile-form'
import { useProfileForm } from './useProfileForm'

const h = vi.hoisted(() => ({ update: vi.fn(), toast: vi.fn() }))
vi.mock('../lib/actions', () => ({ updateProfile: h.update }))
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ showToast: h.toast }) }))
// the real helpers are covered by profile-form.test.ts; here only their contract matters
vi.mock('../lib/profile-form', () => ({
    PROFILE_FORM_ID: 'profile-form',
    isDirty: (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b),
    normalize: (f: { penName: string }) => ({ ...f, penName: f.penName.trim() }),
}))

const t = { auth: { accountNotFound: 'NO-ACCOUNT' }, profileDict: { saveFailed: 'FAILED', saveSuccess: 'SAVED' } } as never
const initial = { penName: 'Ann', tagline: '' } as unknown as ProfileForm
const ev = (value: string) => ({ target: { value } }) as React.ChangeEvent<HTMLInputElement>
const setup = () => renderHook(() => useProfileForm(initial, t))
let formEl: HTMLFormElement | null = null
const mountForm = (valid: boolean) => { formEl = document.createElement('form'); formEl.id = 'profile-form'; formEl.reportValidity = vi.fn(() => valid); document.body.appendChild(formEl) }

beforeEach(() => { h.update.mockReset(); h.toast.mockReset(); h.update.mockResolvedValue({ ok: true }) })
afterEach(() => { cleanup(); formEl?.remove(); formEl = null })

describe('useProfileForm', () => {
    it('UT-UPF-01 starts clean: form = initial, not dirty, not saving, can save', () => {
        const { result } = setup(); expect(result.current).toMatchObject({ form: initial, dirty: false, saving: false, canSave: true })
    })
    it('UT-UPF-02 setField edits one field and marks the form dirty; going back to the saved value is clean again', () => {
        const { result } = setup()
        act(() => result.current.setField('tagline' as keyof ProfileForm)(ev('hello')))
        expect(result.current.form).toMatchObject({ penName: 'Ann', tagline: 'hello' }); expect(result.current.dirty).toBe(true)
        act(() => result.current.setField('tagline' as keyof ProfileForm)(ev('')))
        expect(result.current.dirty).toBe(false)
    })
    it('UT-UPF-03 canSave is false while the pen name is blank / only spaces', () => {
        const { result } = setup(); act(() => result.current.setField('penName')(ev('   '))); expect(result.current.canSave).toBe(false)
        act(() => result.current.setField('penName')(ev(' x '))); expect(result.current.canSave).toBe(true)
    })
    it('UT-UPF-04 save success: sends the form, shows the success toast, stores the NORMALISED form as the new baseline (clean again)', async () => {
        const { result } = setup(); act(() => result.current.setField('penName')(ev('  Bob  ')))
        let ok: boolean | undefined; await act(async () => { ok = await result.current.save() })
        expect(ok).toBe(true); expect(h.update).toHaveBeenCalledWith(expect.objectContaining({ penName: '  Bob  ' }))
        expect(h.toast).toHaveBeenCalledWith('SAVED', 'success')
        expect(result.current.form).toMatchObject({ penName: 'Bob' }); expect(result.current.dirty).toBe(false); expect(result.current.saving).toBe(false)
    })
    it('UT-UPF-05 save failure: "unauthenticated" -> account-not-found message, anything else -> generic failure; stays dirty, returns false', async () => {
        const { result } = setup(); act(() => result.current.setField('penName')(ev('X')))
        h.update.mockResolvedValueOnce({ ok: false, error: 'unauthenticated' })
        let ok: boolean | undefined; await act(async () => { ok = await result.current.save() })
        expect(ok).toBe(false); expect(h.toast).toHaveBeenLastCalledWith('NO-ACCOUNT', 'error'); expect(result.current.dirty).toBe(true)
        h.update.mockResolvedValueOnce({ ok: false, error: 'db' })
        await act(async () => { await result.current.save() }); expect(h.toast).toHaveBeenLastCalledWith('FAILED', 'error'); expect(result.current.saving).toBe(false)
    })
    it('UT-UPF-06 browser validation first: an invalid form (reportValidity false) aborts without calling the server', async () => {
        mountForm(false); const { result } = setup()
        let ok: boolean | undefined; await act(async () => { ok = await result.current.save() })
        expect(ok).toBe(false); expect(h.update).not.toHaveBeenCalled(); expect(h.toast).not.toHaveBeenCalled()
    })
    it('UT-UPF-07 a valid DOM form lets the save through; without the form element in the DOM the save still runs', async () => {
        mountForm(true); const a = setup(); await act(async () => { await a.result.current.save() }); expect(h.update).toHaveBeenCalledTimes(1); expect(formEl!.reportValidity).toHaveBeenCalled()
        formEl!.remove(); formEl = null
        const b = setup(); await act(async () => { await b.result.current.save() }); expect(h.update).toHaveBeenCalledTimes(2)
    })
    it('UT-UPF-08 a second save while one is running is ignored (returns false)', async () => {
        let release!: (v: { ok: true }) => void; h.update.mockReturnValueOnce(new Promise((r) => { release = r }))
        const { result } = setup(); let first!: Promise<boolean>
        act(() => { first = result.current.save() }); expect(result.current.saving).toBe(true)
        let second: boolean | undefined; await act(async () => { second = await result.current.save() })
        expect(second).toBe(false); expect(h.update).toHaveBeenCalledTimes(1)
        await act(async () => { release({ ok: true }); await first }); expect(result.current.saving).toBe(false)
    })
    it('UT-UPF-09 reset puts the last saved values back', async () => {
        const { result } = setup(); act(() => result.current.setField('penName')(ev('Temp'))); act(() => result.current.reset())
        expect(result.current.form).toMatchObject({ penName: 'Ann' }); expect(result.current.dirty).toBe(false)
        act(() => result.current.setField('penName')(ev('Saved'))); await act(async () => { await result.current.save() })
        act(() => result.current.setField('penName')(ev('Again'))); act(() => result.current.reset()); expect(result.current.form.penName).toBe('Saved')
    })
})
