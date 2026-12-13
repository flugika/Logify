// apps/web/src/lib/nav.test.ts   P1   UT-NAV-01..
import { describe, expect, it } from 'vitest'
import type { T } from '@/lib/i18n/t'
import { NAV, navFor, navStrings, type Role } from './nav'

// Thai UI strings expected from the app are written as escapes so the source and the test output stay English-only.
const TH = {
    manage: '\u0e08\u0e31\u0e14\u0e01\u0e32\u0e23',
    reportsDesc: '\u0e15\u0e23\u0e27\u0e08\u0e1a\u0e17\u0e04\u0e27\u0e32\u0e21\u0e17\u0e35\u0e48\u0e16\u0e39\u0e01\u0e23\u0e35\u0e1e\u0e2d\u0e23\u0e4c\u0e15',
    supportDesc: '\u0e2d\u0e48\u0e32\u0e19\u0e41\u0e25\u0e30\u0e15\u0e2d\u0e1a\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e08\u0e32\u0e01\u0e1c\u0e39\u0e49\u0e43\u0e0a\u0e49',
    waiting: '\u0e23\u0e2d\u0e15\u0e23\u0e27\u0e08',
    clear: '\u0e44\u0e21\u0e48\u0e21\u0e35\u0e07\u0e32\u0e19\u0e04\u0e49\u0e32\u0e07',
}

const t = { music: { title: 'Music' }, reportsAdmin: { nav: 'Reports' }, supportAdmin: { nav: 'Support' }, write: 'Write' } as unknown as T
const ids = (role: Role, where: 'bar' | 'menu' = 'bar') => navFor(role, 'th', t, where).map((i) => i.id)
const STAFF: Role[] = ['moderator', 'admin']

describe('navFor', () => {
    it.each(['guest', 'user'] as Role[])('UT-NAV-01 %s sees only the public items (music, write), no staff items', (r) => {
        expect(ids(r)).toEqual(['music', 'write'])
    })
    it('UT-NAV-02 moderator also sees reports and support, in declaration order (but not the admin-only features switch)', () => {
        expect(ids('moderator')).toEqual(['music', 'reports', 'support', 'write'])
    })
    it('UT-NAV-02b admin additionally sees features (feature_status switches), placed with the other staff items', () => {
        expect(ids('admin')).toEqual(['music', 'reports', 'support', 'features', 'write'])
    })
    it('UT-NAV-03 the music link goes to the admin page for staff and the public page for everyone else', () => {
        const href = (r: Role) => navFor(r, 'en', t, 'bar').find((i) => i.id === 'music')!.href
        expect(href('guest')).toBe('/en/music'); expect(href('user')).toBe('/en/music')
        expect(href('moderator')).toBe('/en/admin/music'); expect(href('admin')).toBe('/en/admin/music')
    })
    it('UT-NAV-04 hrefs carry the locale', () => {
        const by = (l: 'th' | 'en') => Object.fromEntries(navFor('admin', l, t, 'bar').map((i) => [i.id, i.href]))
        expect(by('th')).toMatchObject({ reports: '/th/admin/reports', support: '/th/admin/support', features: '/th/admin/features', write: '/th/write' })
        expect(by('en')).toMatchObject({ reports: '/en/admin/reports', support: '/en/admin/support', features: '/en/admin/features', write: '/en/write' })
    })
    it('UT-NAV-05 labels come from the dictionary (features is a fixed English label)', () => {
        expect(navFor('admin', 'th', t, 'bar').map((i) => i.label)).toEqual(['Music', 'Reports', 'Support', 'Features', 'Write'])
    })
    it('UT-NAV-06 only "write" is primary', () => {
        expect(navFor('admin', 'th', t, 'bar').filter((i) => i.primary).map((i) => i.id)).toEqual(['write'])
    })
    it('UT-NAV-07 staff items belong to the "manage" group with localised label, icon, tone and description; public items have none', () => {
        const items = Object.fromEntries(navFor('admin', 'en', t, 'bar').map((i) => [i.id, i]))
        expect(items.reports).toMatchObject({ group: 'manage', groupLabel: 'Manage', icon: 'flag', tone: 'wine', desc: 'Review reported articles' })
        expect(items.support).toMatchObject({ group: 'manage', groupLabel: 'Manage', icon: 'chat', tone: 'indigo', desc: 'Read and answer user messages' })
        expect(items.features).toMatchObject({ group: 'manage', groupLabel: 'Manage', tone: 'teal', desc: 'Turn site and Plus features on or off' })
        for (const id of ['music', 'write']) expect(items[id]).toMatchObject({ group: undefined, groupLabel: undefined, desc: undefined })
        const th = Object.fromEntries(navFor('admin', 'th', t, 'bar').map((i) => [i.id, i]))
        expect(th.reports.groupLabel).toBe(TH.manage); expect(th.reports.desc).toBe(TH.reportsDesc); expect(th.support.desc).toBe(TH.supportDesc)
    })
    it('UT-NAV-08 nothing is placed in the "menu" slot yet', () => {
        for (const r of ['guest', 'user', 'moderator', 'admin'] as Role[]) expect(ids(r, 'menu')).toEqual([])
    })
})

describe('NAV table', () => {
    it('UT-NAV-09 ids are unique; items with a group are staff only (never visible to guest/user) and the admin sees all of them', () => {
        expect(new Set(NAV.map((i) => i.id)).size).toBe(NAV.length)
        for (const i of NAV.filter((x) => x.group)) {
            expect(i.show, i.id).toBeTruthy()
            expect(i.show!.every((r) => STAFF.includes(r)), `${i.id} must not be visible to guest/user`).toBe(true)
            expect(i.show, `${i.id} must be visible to admin`).toContain('admin')
        }
    })
    it('UT-NAV-09b the admin-only items are exactly the ones a moderator does not get', () => {
        const adminOnly = NAV.filter((i) => i.show && !i.show.includes('moderator')).map((i) => i.id)
        expect(adminOnly).toEqual(['features'])
    })
})

describe('navStrings', () => {
    it('UT-NAV-10 localised dropdown strings', () => {
        expect(navStrings('th')).toEqual({ waiting: TH.waiting, clear: TH.clear })
        expect(navStrings('en')).toEqual({ waiting: 'waiting', clear: 'All clear' })
    })
})
