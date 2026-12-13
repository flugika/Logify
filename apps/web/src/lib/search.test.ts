// Place at apps/web/src/lib/search.test.ts  (not yet run in the real repo)
// Note: this file is the client-side / fuzzy helper, NOT the PostgREST filter sanitiser (the UT-SRCH plan items for that live in queries.ts).
import { describe, it, expect, vi } from 'vitest'
import { readQuery, buildHref, searchItems } from './search'

// Thai and emoji samples are written as escapes so the source and the test output stay English-only.
const TH_HELLO = '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35'
const TH_WORLD = '\u0e0a\u0e32\u0e27\u0e42\u0e25\u0e01'
const GRIN = '\u{1F600}'

describe('readQuery', () => {
    it.each([
        [undefined, ''], [[], ''], [[''], ''], [['a', 'b'], 'a'], ['  a   b\t\nc ', 'a b c'], ['   ', ''],
    ])('UT-SRCH-01 readQuery(%j) -> %j', (raw, want) => { expect(readQuery(raw as never)).toBe(want) })
    it('UT-SRCH-01b readQuery collapses whitespace inside Thai text', () => {
        expect(readQuery(`${TH_HELLO}  ${TH_WORLD}`)).toBe(`${TH_HELLO} ${TH_WORLD}`)
    })
    it('UT-SRCH-02 truncates length (after collapsing whitespace)', () => {
        expect(readQuery('a'.repeat(200))).toHaveLength(80)
        expect(readQuery('abcdef', 3)).toBe('abc')
        expect(readQuery('a   b', 3)).toBe('a b')
    })
    it('UT-SRCH-03 preserves special characters (escaping is caller responsibility)', () => {
        expect(readQuery("%_\\,()'\"<>")).toBe("%_\\,()'\"<>")
    })
    it('UT-SRCH-04 (F-23) slicing mid-surrogate pair (emoji) must not produce a string that makes encodeURIComponent throw', () => {
        const q = readQuery('a'.repeat(79) + GRIN)
        expect(() => encodeURIComponent(q)).not.toThrow()
    })
    it('UT-SRCH-05 never cuts a Thai cluster (consonant + tone mark + vowel)', () => {
        const q = '\u0e01\u0e19\u0e49\u0e33' // 1 + 3 code units
        expect(readQuery(q, 3)).toBe('\u0e01')
        expect(readQuery(q, 4)).toBe(q)
    })
})

describe('buildHref', () => {
    it('UT-SRCH-06 skips null/undefined/empty but keeps 0', () => {
        expect(buildHref('/search', { q: 'hi', a: null, b: undefined, c: '', n: 0 })).toBe('/search?q=hi&n=0')
        expect(buildHref('/search', {})).toBe('/search')
        expect(buildHref('/search', { a: null })).toBe('/search')
    })
    it('UT-SRCH-07 encodes Thai / special chars / & = # in values', () => {
        const value = `${TH_HELLO} & a=b#c`
        const href = buildHref('/s', { q: value })
        const u = new URL('http://x' + href)
        expect(u.searchParams.get('q')).toBe(value)
        expect(u.hash).toBe('')
    })
    it('UT-SRCH-08 (F-24) base already containing ? should append with & instead of duplicate ?', () => {
        expect(buildHref('/a?x=1', { q: 'b' })).toBe('/a?x=1&q=b')
    })
})

describe('searchItems', () => {
    type It = { n: string }
    const items: It[] = [{ n: TH_HELLO }, { n: 'hello' }, { n: 'world' }]
    const keys = [{ get: (x: It) => x.n }]
    it('UT-SRCH-09 empty query -> copy of original list (not the same reference)', () => {
        const out = searchItems(items, '', keys)
        expect(out).toEqual(items)
        expect(out).not.toBe(items)
    })
    it('UT-SRCH-10 matches keyword (en/th)', () => {
        expect(searchItems(items, 'hello', keys)).toContain(items[1])
        expect(searchItems(items, TH_HELLO, keys)).toContain(items[0])
    })
    it.each([
        ['open paren', '('], ['open bracket', '['], ['star', '*'], ['plus', '+'], ['backslash', '\\'], ['percent', '%'],
        ['underscore', '_'], ['emoji', GRIN], ['dot star', '.*'], ['dollar caret', '$^'],
    ])('UT-SRCH-11 query (%s) does not throw', (_n, q) => {
        const spy = vi.fn()
        expect(() => spy(searchItems(items, q, keys))).not.toThrow()
        expect(Array.isArray(spy.mock.calls[0][0])).toBe(true)
    })
})
