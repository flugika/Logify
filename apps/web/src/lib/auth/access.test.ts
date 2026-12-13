import { describe, it, expect } from 'vitest'
import { ACCESS, accessFor, needsAuth } from './access'

describe('accessFor / needsAuth', () => {
    it.each(Object.keys(ACCESS))('UT-ACCESS-01 /%s and everything below it use the registry entry', (key) => {
        expect(accessFor(key)).toBe(ACCESS[key])
        expect(accessFor(`${key}/anything/deeper`)).toBe(ACCESS[key])
        expect(accessFor(`/${key}/`)).toBe(ACCESS[key]) // leading / trailing slashes are ignored
        expect(accessFor(`///${key}///`)).toBe(ACCESS[key])
    })

    // "signup" is NOT here any more: it is public but carries a feature_status switch (see UT-ACCESS-02b)
    it.each(['', '/', 'a/some-slug', 'u/someone', 'b/42', 'plus', 'login', 'support', 'privacy', 'terms', 'music', 'music/other'])(
        'UT-ACCESS-02 public page "%s" needs nothing', (rest) => {
            expect(accessFor(rest)).toEqual({})
            expect(needsAuth(rest)).toBe(false)
        })

    it('UT-ACCESS-02b signup stays public (no login, no role) but is gated by the auth.signup switch (feature_status)', () => {
        for (const rest of ['signup', 'signup/', 'signup/check-email']) {
            expect(accessFor(rest)).toEqual({ switch: 'auth.signup' })
            expect(needsAuth(rest)).toBe(false)
        }
    })

    it.each(['writer', 'write-up', 'writeups/1', 'administrator', 'administer', 'medicine', 'me2', 'settingsx', 'analytics2', 'library2', 'music/suggestions', 'music/suggest2', 'signups', 'signup2'])(
        'UT-ACCESS-03 matches whole segments only: "%s" is NOT protected', (rest) => {
            expect(needsAuth(rest)).toBe(false)
        })

    it('UT-ACCESS-04 the longest prefix wins (music/suggest is protected, music is not)', () => {
        expect(needsAuth('music')).toBe(false)
        expect(needsAuth('music/suggest')).toBe(true)
        expect(needsAuth('music/suggest/new')).toBe(true)
    })

    it('UT-ACCESS-05 admin needs login AND a staff role; analytics needs login AND its feature', () => {
        expect(accessFor('admin/reports')).toEqual({ auth: true, roles: ['moderator', 'admin'] })
        expect(accessFor('admin/support')).toEqual({ auth: true, roles: ['moderator', 'admin'] })
        expect(accessFor('analytics')).toMatchObject({ auth: true, feature: 'analytics.access' })
    })

    // A role/feature without auth would never be enforced by the middleware (it only checks that a session exists).
    // The only entries allowed to skip login are public pages that carry nothing but a feature_status switch.
    it('UT-ACCESS-06 every entry requires login, except public pages that only declare a switch', () => {
        for (const [k, v] of Object.entries(ACCESS)) {
            if (v.auth === true) continue
            expect(v.roles, `${k}: roles without auth is never enforced`).toBeUndefined()
            expect(v.feature, `${k}: feature without auth is never enforced`).toBeUndefined()
            expect(v.switch, `${k}: an entry without auth must at least declare a switch`).toBeDefined()
        }
    })

    it('UT-ACCESS-07 keys have no leading/trailing slash and no upper case (lookups are case-sensitive, like Next routing)', () => {
        for (const k of Object.keys(ACCESS)) expect(k).toMatch(/^[a-z][a-z0-9/-]*[a-z0-9]$/)
    })

    // Documents WHO is responsible for decoding. Middleware passes nextUrl.pathname, which stays percent-encoded.
    it.each(['%77rite', 'wr%69te/x', 'Write', 'WRITE'])(
        'UT-ACCESS-08 "%s" is not decoded or case-folded here (so it is public to the middleware)', (rest) => {
            expect(needsAuth(rest)).toBe(false)
        })
})
