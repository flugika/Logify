import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'

const m = vi.hoisted(() => ({
  accessFor: vi.fn(),
  requireUser: vi.fn(),
  getSession: vi.fn(),
  requireFeature: vi.fn(),
  href: vi.fn(),
}))
vi.mock('@/lib/auth/access', () => ({ accessFor: m.accessFor }))
vi.mock('@/lib/auth/guards', () => ({ requireUser: m.requireUser }))
vi.mock('@/lib/auth/session', () => ({ getSession: m.getSession }))
vi.mock('@/lib/entitlements', () => ({ requireFeature: m.requireFeature }))
vi.mock('./upgrade', () => ({ getUpgradeHref: m.href }))
vi.mock('../components/LockedFeature', () => ({ LockedFeature: () => null }))
// notFound() จริงของ Next throw error พิเศษ (ข้อความต่างกันตามเวอร์ชัน) จึง mock ให้ throw ข้อความคงที่
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_NOT_FOUND') } }))
vi.mock('server-only', () => ({}))

import { gatePage } from './page-gate'

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset())
  m.accessFor.mockReturnValue({})
  m.getSession.mockResolvedValue({ role: 'user' })
  m.requireFeature.mockResolvedValue({ ok: true })
  m.href.mockResolvedValue('/th/plus')
})

describe('gatePage', () => {
  it('IT-GATE-01: page with no rule passes (null)', async () => {
    expect(await gatePage('th', 'library')).toBeNull()
    expect(m.requireUser).not.toHaveBeenCalled()
    expect(m.getSession).not.toHaveBeenCalled()
    expect(m.requireFeature).not.toHaveBeenCalled()
  })

  it('IT-GATE-02: looks the rule up by the given key', async () => {
    await gatePage('th', 'analytics')
    expect(m.accessFor).toHaveBeenCalledWith('analytics')
  })

  it('IT-GATE-03: auth rule calls requireUser with locale and return path', async () => {
    m.accessFor.mockReturnValue({ auth: true })
    await gatePage('en', 'settings/plan')
    expect(m.requireUser).toHaveBeenCalledWith('en', '/en/settings/plan')
  })

  it('IT-GATE-04: requireUser redirect (throw) stops the chain', async () => {
    m.accessFor.mockReturnValue({ auth: true, roles: ['admin'], feature: 'analytics.access' })
    m.requireUser.mockRejectedValue(new Error('NEXT_REDIRECT'))
    await expect(gatePage('th', 'admin')).rejects.toThrow('NEXT_REDIRECT')
    expect(m.getSession).not.toHaveBeenCalled()
    expect(m.requireFeature).not.toHaveBeenCalled()
  })

  it('IT-GATE-05: role not allowed → notFound (hides page existence)', async () => {
    m.accessFor.mockReturnValue({ roles: ['admin', 'staff'] })
    m.getSession.mockResolvedValue({ role: 'user' })
    await expect(gatePage('th', 'admin')).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('IT-GATE-06: allowed role passes', async () => {
    m.accessFor.mockReturnValue({ roles: ['admin', 'staff'] })
    m.getSession.mockResolvedValue({ role: 'staff' })
    expect(await gatePage('th', 'admin')).toBeNull()
  })

  it('IT-GATE-07: role check happens before feature check', async () => {
    m.accessFor.mockReturnValue({ roles: ['admin'], feature: 'analytics.access' })
    await expect(gatePage('th', 'x')).rejects.toThrow('NEXT_NOT_FOUND')
    expect(m.requireFeature).not.toHaveBeenCalled()
  })

  it('IT-GATE-08: feature granted → null', async () => {
    m.accessFor.mockReturnValue({ feature: 'analytics.access' })
    expect(await gatePage('th', 'analytics')).toBeNull()
    expect(m.requireFeature).toHaveBeenCalledWith('analytics.access')
  })

  it('IT-GATE-09: feature missing → locked page element, URL unchanged (no redirect)', async () => {
    m.accessFor.mockReturnValue({ feature: 'analytics.access' })
    m.requireFeature.mockResolvedValue({ ok: false, error: 'feature_required', feature: 'analytics.access' })
    const el = (await gatePage('th', 'analytics')) as ReactElement<Record<string, unknown>>
    expect(el).not.toBeNull()
    expect(el.props).toMatchObject({ locale: 'th', feature: 'analytics.access', upgradeHref: '/th/plus', variant: 'page' })
  })

  it('IT-GATE-10: not on sale → upgradeHref null in locked page', async () => {
    m.accessFor.mockReturnValue({ feature: 'analytics.access' })
    m.requireFeature.mockResolvedValue({ ok: false, error: 'feature_required', feature: 'analytics.access' })
    m.href.mockResolvedValue(null)
    const el = (await gatePage('en', 'analytics')) as ReactElement<Record<string, unknown>>
    expect(el.props.upgradeHref).toBeNull()
  })

  it('IT-GATE-11: guest on a feature-only rule (no auth flag) is shown the locked page, not redirected', async () => {
    m.accessFor.mockReturnValue({ feature: 'analytics.access' })
    m.requireFeature.mockResolvedValue({ ok: false, error: 'feature_required', feature: 'analytics.access' })
    expect(await gatePage('th', 'analytics')).not.toBeNull()
    expect(m.requireUser).not.toHaveBeenCalled()
  })
})
