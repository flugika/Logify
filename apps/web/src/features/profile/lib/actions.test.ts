import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

const q = vi.hoisted(() => ({
  getMyProfile: vi.fn(), updateProfile: vi.fn(), changePassword: vi.fn(), sendReauthCode: vi.fn(), listThemeClips: vi.fn(),
}))
vi.mock('./queries', () => q)

import * as actions from './actions'

beforeEach(() => Object.values(q).forEach((f) => f.mockReset().mockResolvedValue('result')))

describe('profile server-action facade', () => {
  it('IT-PACT-01: getMyProfile / sendReauthCode / listThemeClips delegate and return the result', async () => {
    expect(await actions.getMyProfile()).toBe('result')
    expect(await actions.sendReauthCode()).toBe('result')
    expect(await actions.listThemeClips()).toBe('result')
    expect(q.getMyProfile).toHaveBeenCalledWith()
  })
  it('IT-PACT-02: updateProfile forwards form and image paths unchanged', async () => {
    const form = { penName: 'a' } as never, img = { avatarPath: null }
    await actions.updateProfile(form, img)
    expect(q.updateProfile).toHaveBeenCalledWith(form, img)
  })
  it('IT-PACT-03: changePassword forwards password and optional nonce', async () => {
    await actions.changePassword('pw', '123456')
    expect(q.changePassword).toHaveBeenCalledWith('pw', '123456')
    await actions.changePassword('pw')
    expect(q.changePassword).toHaveBeenLastCalledWith('pw', undefined)
  })
  it('IT-PACT-04: errors from queries propagate (listThemeClips throws list_failed upstream)', async () => {
    q.listThemeClips.mockRejectedValue(new Error('list_failed'))
    await expect(actions.listThemeClips()).rejects.toThrow('list_failed')
  })
  it('SEC-PACT-05: the facade exposes only the five intended actions (every export is a public endpoint)', () => {
    expect(Object.keys(actions).sort()).toEqual(['changePassword', 'getMyProfile', 'listThemeClips', 'sendReauthCode', 'updateProfile'])
  })
  it('SEC-PACT-06: file is a "use server" module', () => {
    expect(readFileSync(new URL('./actions.ts', import.meta.url), 'utf8').trimStart().startsWith("'use server'")).toBe(true)
  })
})
