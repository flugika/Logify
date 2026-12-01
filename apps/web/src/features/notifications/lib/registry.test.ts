import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import {
    NOTIF_REGISTRY, NOTIF_TYPES, STAFF_QUEUES, toItem, toItems, hrefFor, isNotifType, type NotifRow,
} from './registry'

const mk = (over: Partial<NotifRow> = {}) =>
    toItem({ id: '1', type: 'like', at: '2026-11-25T00:00:00Z', ...over })

describe('isNotifType', () => {
    it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty', '', 'LIKE'])('rejects %s', (t) =>
        expect(isNotifType(t)).toBe(false))
    it.each(NOTIF_TYPES)('accepts %s', (t) => expect(isNotifType(t)).toBe(true))
})

describe('hrefFor', () => {
    it.each(['th', 'en'] as const)('unregistered type falls back without throwing (%s)', (l) =>
        expect(hrefFor(mk({ type: 'constructor' }), l)).toBe(`/${l}/notifications`))
    it('like without slug -> /notifications', () => expect(hrefFor(mk(), 'th')).toBe('/th/notifications'))
    it('like encodes slug (no path traversal)', () => {
        const h = hrefFor(mk({ payload: { slug: 'a/../x' } }), 'en')
        expect(h).toBe('/en/a/a%2F..%2Fx')
    })
    it('like encodes Thai slug', () =>
        expect(hrefFor(mk({ payload: { slug: 'สวัสดี' } }), 'th')).toBe(`/th/a/${encodeURIComponent('สวัสดี')}`))
    it('follow without actor -> /notifications', () =>
        expect(hrefFor(mk({ type: 'follow' }), 'en')).toBe('/en/notifications'))
    it('follow with junk actors does not throw and falls back', () =>
        expect(hrefFor(mk({ type: 'follow', actors: [null, {}, { username: 5 }] }), 'en')).toBe('/en/notifications'))
    it('follow encodes username', () =>
        expect(hrefFor(mk({ type: 'follow', actors: [{ id: '1', pen_name: 'P', username: 'a b' }] }), 'en'))
            .toBe('/en/u/a%20b'))
})

describe('toItem', () => {
    it('applies defaults', () =>
        expect(mk()).toMatchObject({ count: 1, payload: {}, targetType: null, targetId: null, read: false, actors: [] }))
    it('non-array actors -> []', () => expect(mk({ actors: 'x' }).actors).toEqual([]))
    it('filters invalid actor entries', () => {
        const good = { id: '1', pen_name: 'P', username: 'u' }
        expect(mk({ actors: [null, good, { id: '2' }] }).actors).toEqual([good])
    })
    it.each([false, 0, null, undefined])('read=%s -> false', (r) =>
        expect(mk({ read: r as boolean | null | undefined }).read).toBe(false))
    it.each([0, -3, NaN, null, undefined])('count=%s -> 1', (c) => expect(mk({ count: c as number }).count).toBe(1))
    it('count keeps valid integers', () => expect(mk({ count: 5 }).count).toBe(5))
    it('payload drops non-string values', () =>
        expect(mk({ payload: { slug: 'a', n: 0, o: {} } }).payload).toEqual({ slug: 'a' }))
})

describe('toItems', () => {
    it('drops unregistered types, keeps order', () => {
        const rows: NotifRow[] = [
            { id: '1', type: 'like', at: 'x' },
            { id: '2', type: 'constructor', at: 'x' },
            { id: '3', type: 'follow', at: 'x' },
        ]
        expect(toItems(rows).map((i) => i.id)).toEqual(['1', '3'])
    })
})

describe('registry integrity', () => {
    it.each(NOTIF_TYPES)('%s has valid icon/tone/priority/windowSec/href', (t) => {
        const d = NOTIF_REGISTRY[t]
        expect(d.icon).toBeTruthy()
        expect(d.tone).toBeTruthy()
        expect(d.windowSec).toBeGreaterThanOrEqual(0)
        expect(['low', 'normal', 'high']).toContain(d.priority)
        expect(d.href(mk({ type: t }), 'th')).toMatch(/^\/th\//)
    })

    // registry.test.ts lives in apps/web/src/features/notifications/lib -> repo root is 6 levels up
    const sqlPath = resolve(
        dirname(fileURLToPath(import.meta.url)),
        '../../../../../../supabase/migrations/20261124000000_notifications.sql',
    )
    it.skipIf(!existsSync(sqlPath))('the migration emits exactly the registered types', () => {
        const sql = readFileSync(sqlPath, 'utf8')
        // literal type, e.g. _notify_safe(a.author_id, 'like', ...). A literal followed by || is handled below.
        const literal = [...sql.matchAll(/_notify_safe\(\s*[\w.]+,\s*'([a-z_]+)'(?!\s*\|\|)/g)].map((m) => m[1]!)
        // built type: 'music_' || new.status::text, guarded by new.status in ('approved','rejected')
        const built = [...sql.matchAll(
            /new\.status in \(([^)]*)\)\s*then\s*perform _notify_safe\(\s*[\w.]+,\s*'([a-z_]+)'\s*\|\|\s*new\.status::text/g,
        )].flatMap((m) => [...m[1]!.matchAll(/'([a-z_]+)'/g)].map((v) => `${m[2]}${v[1]}`))

        expect([...new Set([...literal, ...built])].sort()).toEqual([...NOTIF_TYPES].sort())
    })
})

describe('STAFF_QUEUES', () => {
    it.each(['th', 'en'] as const)('every href starts with /%s/admin/', (l) =>
        STAFF_QUEUES.forEach((q) => q.href && expect(q.href(l)).toMatch(new RegExp(`^/${l}/admin/`))))
    it('kinds are unique', () =>
        expect(new Set(STAFF_QUEUES.map((q) => q.kind)).size).toBe(STAFF_QUEUES.length))
})