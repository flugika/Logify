import { describe, it, expect } from 'vitest'
import { ACCESS, accessFor, needsAuth } from './access'

describe('accessFor / needsAuth', () => {
    it.each(Object.keys(ACCESS))('UT-ACCESS-01 /%s and everything below it use the registry entry', (key) => {
        expect(accessFor(key)).toBe(ACCESS[key])
        expect(accessFor(`${key}/anything/deeper`)).toBe(ACCESS[key])
        expect(accessFor(`/${key}/`)).toBe(ACCESS[key]) // leading / trailing slashes are ignored
        expect(accessFor(`///${key}///`)).toBe(ACCESS[key])
    })

    it.each(['', '/', 'a/some-slug', 'u/someone', 'b/42', 'plus', 'login', 'signup', 'support', 'privacy', 'terms', 'music', 'music/other'])(
        'UT-ACCESS-02 public page "%s" needs nothing', (rest) => {
            expect(accessFor(rest)).toEqual({})
            expect(needsAuth(rest)).toBe(false)
        })

    it.each(['writer', 'write-up', 'writeups/1', 'administrator', 'administer', 'medicine', 'me2', 'settingsx', 'analytics2', 'library2', 'music/suggestions', 'music/suggest2'])(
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
        expect(accessFor('analytics')).toMatchObject({ auth: true, feature: 'analytics.access' })
    })

    it('UT-ACCESS-06 every entry requires login (a role/feature without auth would never be enforced by middleware)', () => {
        for (const [k, v] of Object.entries(ACCESS)) expect(v.auth, k).toBe(true)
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